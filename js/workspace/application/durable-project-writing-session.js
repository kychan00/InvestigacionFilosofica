import {decodeProjectArchive} from "./project-archive.js";
import {planDurableProjectMaterialization} from "./durable-project-materialization.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// Errors from codecs, allocators or the injected port may contain private
// document contents or SDK paths. Expose only a bounded code and fixed text.
const safeCodes=new Set(["INVALID","UNSUPPORTED","LIMIT","UNAUTHENTICATED","NOT_FOUND","CONFLICT","READ_ONLY","SESSION_ENDED","ACK_UNKNOWN","UNAVAILABLE"]);
function publicCode(error,fallback){
 try{return safeCodes.has(error?.code)?error.code:fallback;}catch{return fallback;}
}
function privateFailure(code){
 fail(code,code==="ACK_UNKNOWN"?"Confirmación de restauración incierta.":code==="SESSION_ENDED"?"Consulta de escritura cerrada.":"Operación de respaldo no disponible; revise la solicitud.");
}

// One outstanding identity per trusted account owner. No archive, title,
// credentials, browser storage or automatic replay. Retain only in memory.
const validId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v)&&!/^__.*__$/.test(v);
export function createDurableRestoreRecovery(ownerUid){
 if(!validId(ownerUid))fail("INVALID","Identidad de recuperación inválida.");
 let pending=null;
 return Object.freeze({ownerUid,get pending(){return pending;},
  reserve({scope,operationId}){
   if(pending)fail("CONFLICT","Hay una restauración sin conciliar.");
   if(scope?.scopeKind!=="project"||!validId(scope.projectId)||!validId(operationId))fail("INVALID","Identidad de restauración inválida.");
   pending=Object.freeze({scope:Object.freeze({scopeKind:"project",projectId:scope.projectId}),operationId});
   return pending;
  },
  settle(handle){if(!pending||pending!==handle)return false;pending=null;return true;}
 });
}

// UI-owned lease over an injected isolated port. No SDK, HTTP, storage,
// production token or authority here. The trusted owner supplies an account/
// scope lifetime signal. A closed lease never publishes an in-flight result.
export function createDurableProjectWritingSession({port,actor,sourceRequest,allocateId,allocateProjectId,allocateOperationId,signal,recovery}){
 if(port?.environment!=="emulator"||typeof port.capture!=="function"||typeof port.restore!=="function"||
   actor?.emailVerified!==true||typeof allocateId!=="function"||typeof allocateProjectId!=="function"||typeof allocateOperationId!=="function"||
   sourceRequest?.scope?.scopeKind!=="project")fail("INVALID","Puerto de escritura aislado requerido.");
 if(!validId(actor.uid)||port.ownerUid!==actor.uid||recovery?.ownerUid!==actor.uid)fail("UNAUTHENTICATED","Identidad de respaldo incompatible.");
 if(typeof port.inspectRestore!=="function"||typeof recovery.reserve!=="function"||typeof recovery.settle!=="function")fail("INVALID","Recuperación aislada requerida.");
 if(!signal||typeof signal.addEventListener!=="function"||typeof signal.removeEventListener!=="function"||typeof signal.aborted!=="boolean")fail("INVALID","Vigencia de sesión requerida.");
 if(signal.aborted)fail("SESSION_ENDED","Consulta de escritura cerrada.");
 const source=structuredClone(sourceRequest),owner=Object.freeze({...actor}),lifetime=new AbortController();
 let state=recovery.pending?"recovery":"idle",closed=false,request=null,review=null,handle=null;
 function close(){
  if(closed)return;
  closed=true;request=null;review=null;handle=null;state="closed";
  signal.removeEventListener("abort",close);lifetime.abort();
 }
 function guard(){
  if(signal.aborted)close();
  if(closed)fail("SESSION_ENDED","Consulta de escritura cerrada.");
  if(port.ownerUid!==owner.uid){close();fail("SESSION_ENDED","Consulta de escritura cerrada.");}
 }
 signal.addEventListener("abort",close,{once:true});
 function idle(){guard();if(state==="idle"&&recovery.pending)state="recovery";if(state!=="idle")fail("CONFLICT","Hay una restauración en revisión o pendiente.");}
 async function capture(){
  idle();state="capturing";
  try{
   const a=await port.capture(structuredClone(source));guard();
   const d=decodeProjectArchive(a.text).data;
   if(a.environment!=="emulator"||a.confirmedOnly!==true||d.schemaVersion!==2||!equal(d.scope,source.scope)||d.workspace.pending.length||d.workspace.uncertain!==null)fail("INVALID","Captura durable incompatible.");
   return {text:a.text};
  }catch(error){guard();privateFailure(publicCode(error,"UNAVAILABLE"));}
  finally{if(!closed)state="idle";}
 }
 function prepare(text,title){
  idle();
  try{return prepareReview(text,title);}
  catch(error){guard();privateFailure(publicCode(error,"INVALID"));}
 }
 function prepareReview(text,title){
  if(typeof title!=="string"||!title.trim()||title!==title.trim()||title.length>240)fail("INVALID","Título de destino requerido.");
  const scope={scopeKind:"project",projectId:allocateProjectId()},operationId=allocateOperationId();
  if(typeof operationId!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(operationId)||/^__.*__$/.test(operationId))fail("INVALID","Identidad de restauración inválida.");
  // Compile the full candidate before presenting a confirmation. The
  // preview is not the SDK's transaction or authorization; it cannot
  // establish destination absence or account-library capacity.
  const p=planDurableProjectMaterialization({text,actor:owner,targetScope:scope,allocateId,
   activationId:"restore-preview-activation",title,importedAt:{seconds:0,nanoseconds:0}}),{summary}=decodeProjectArchive(p.targetArchive);
  // Allocators are injected callbacks; recheck after the synchronous plan.
  guard();
  // Preview identities are advisory, never forwarded as a privileged plan.
  request={scope,operationId,title,text,confirmed:true};
  review=Object.freeze({scope:Object.freeze({...scope}),title,summary,unavailableCount:p.unavailableReferences.length,
   unavailableNoteRevisionCount:p.unavailableNoteRevisions.reduce((n,r)=>n+r.revisions.length,0),
   provenanceUnavailableCount:p.checkpointProvenanceUnavailable.length,estimatedWriteCount:p.writes.length,requiresReview:true});
  state="review";return review;
 }
 async function confirm({confirmed}={}){
  guard();
  if(confirmed!==true||!["review","uncertain"].includes(state)||!request)fail("INVALID","Confirme la restauración vigente.");
  const wasUncertain=state==="uncertain";
  if(!handle)handle=recovery.reserve(request);
  if(recovery.pending!==handle)fail("CONFLICT","La identidad de restauración cambió.");
  state="restoring";
  try{
   const result=await port.restore(structuredClone(request));guard();
   if(result?.environment!=="emulator"||result.status!=="confirmed"||!equal(result.scope,request.scope)||typeof result.activationId!=="string"||!result.activationId)fail("ACK_UNKNOWN","Respuesta de restauración no verificable.");
   const outcome=Object.freeze({scope:Object.freeze({...result.scope}),activationId:result.activationId,replayed:result.replayed===true});
   recovery.settle(handle);handle=null;request=null;review=null;state="idle";return outcome;
  }catch(error){
   guard();
   // A transport failure may happen after commit. Only an explicit
   // pre-commit rejection is safe to discard; never allocate another target
   // when confirmation is unknown.
   const code=publicCode(error,"ACK_UNKNOWN");
   state=["INVALID","UNSUPPORTED","LIMIT","UNAUTHENTICATED","NOT_FOUND","CONFLICT"].includes(code)&&!wasUncertain?"review":"uncertain";
   // The port contract reports a definitive conflict only before staging.
   if(state==="review"){recovery.settle(handle);handle=null;}
   privateFailure(state==="uncertain"&&code==="UNAVAILABLE"?"ACK_UNKNOWN":code);
  }
 }
 async function reconcile(){
  guard();
  if(state==="idle"&&recovery.pending)state="recovery";
  if(state!=="recovery")fail("INVALID","No hay una restauración retirada para consultar.");
  const pending=recovery.pending;
  if(!pending){state="idle";return Object.freeze({status:"resolvedElsewhere"});}
  state="reconciling";
  try{
   const result=await port.inspectRestore(structuredClone(pending));guard();
   if(recovery.pending!==pending)fail("CONFLICT","La identidad de recuperación cambió.");
   if(result?.environment!=="emulator"||!equal(result.scope,pending.scope)||result.operationId!==pending.operationId||
      !["commitObserved","unknown"].includes(result.status))fail("ACK_UNKNOWN","Consulta de restauración no verificable.");
   if(result.status==="commitObserved"){recovery.settle(pending);state="idle";}
   return Object.freeze({status:result.status,scope:pending.scope});
  }catch(error){guard();privateFailure(publicCode(error,"UNAVAILABLE"));}
  finally{if(!closed&&state==="reconciling")state="recovery";}
 }
 function cancel(){guard();if(state!=="review")return false;request=null;review=null;state=recovery.pending?"recovery":"idle";return true;}
 return Object.freeze({capture,prepare,confirm,reconcile,cancel,close,ownerUid:owner.uid,signal:lifetime.signal,
  get state(){return closed?"closed":state==="idle"&&recovery.pending?"recovery":state;},get review(){guard();return review;}});
}
