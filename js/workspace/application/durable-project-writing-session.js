import {decodeProjectArchive} from "./project-archive.js";
import {planDurableProjectMaterialization} from "./durable-project-materialization.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// UI-owned lease over an injected isolated port. No SDK, HTTP, storage,
// production token or authority here. The owner must close on account/scope
// change. A closed lease never publishes an in-flight result.
export function createDurableProjectWritingSession({port,actor,sourceRequest,allocateId,allocateProjectId,allocateOperationId}){
 if(port?.environment!=="emulator"||typeof port.capture!=="function"||typeof port.restore!=="function"||
   actor?.emailVerified!==true||typeof allocateId!=="function"||typeof allocateProjectId!=="function"||typeof allocateOperationId!=="function"||
   sourceRequest?.scope?.scopeKind!=="project")fail("INVALID","Puerto de escritura aislado requerido.");
 const source=structuredClone(sourceRequest),owner=Object.freeze({...actor});
 let state="idle",closed=false,request=null,review=null;
 function guard(){if(closed)fail("SESSION_ENDED","Consulta de escritura cerrada.");}
 function idle(){guard();if(state!=="idle")fail("CONFLICT","Hay una restauración en revisión o pendiente.");}
 async function capture(){
  idle();state="capturing";
  try{
   const a=await port.capture(structuredClone(source));guard();
   const d=decodeProjectArchive(a.text).data;
   if(a.environment!=="emulator"||a.confirmedOnly!==true||d.schemaVersion!==2||!equal(d.scope,source.scope)||d.workspace.pending.length||d.workspace.uncertain!==null)fail("INVALID","Captura durable incompatible.");
   return {text:a.text};
  }finally{if(!closed)state="idle";}
 }
 function prepare(text,title){
  idle();
  if(typeof title!=="string"||!title.trim()||title!==title.trim()||title.length>240)fail("INVALID","Título de destino requerido.");
  const scope={scopeKind:"project",projectId:allocateProjectId()},operationId=allocateOperationId();
  if(typeof operationId!=="string"||!/^[A-Za-z0-9_-]{1,128}$/.test(operationId)||/^__.*__$/.test(operationId))fail("INVALID","Identidad de restauración inválida.");
  // Compile the full candidate before presenting a confirmation. The
  // preview is not the SDK's transaction or authorization; it cannot
  // establish destination absence or account-library capacity.
  const p=planDurableProjectMaterialization({text,actor:owner,targetScope:scope,allocateId,
   activationId:"restore-preview-activation",title,importedAt:{seconds:0,nanoseconds:0}}),{summary}=decodeProjectArchive(p.targetArchive);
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
  const wasUncertain=state==="uncertain";state="restoring";
  try{
   const result=await port.restore(structuredClone(request));guard();
   if(result?.environment!=="emulator"||result.status!=="confirmed"||!equal(result.scope,request.scope)||typeof result.activationId!=="string"||!result.activationId)fail("ACK_UNKNOWN","Respuesta de restauración no verificable.");
   const outcome=Object.freeze({scope:Object.freeze({...result.scope}),activationId:result.activationId,replayed:result.replayed===true});
   request=null;review=null;state="idle";return outcome;
  }catch(error){
   if(closed)fail("SESSION_ENDED","Consulta de escritura cerrada.");
   // A transport failure may happen after commit. Only an explicit
   // pre-commit rejection is safe to discard; never allocate another target
   // when confirmation is unknown.
   state=["INVALID","UNSUPPORTED","LIMIT","UNAUTHENTICATED","NOT_FOUND","CONFLICT"].includes(error?.code)&&!wasUncertain? "review":"uncertain";
   // The port contract reports a definitive conflict only before staging.
   if(error?.code==="ACK_UNKNOWN"||!error?.code)state="uncertain";
   throw error;
  }
 }
 function cancel(){guard();if(state!=="review")return false;request=null;review=null;state="idle";return true;}
 return Object.freeze({capture,prepare,confirm,cancel,get state(){return closed?"closed":state;},get review(){guard();return review;},
  close(){closed=true;request=null;review=null;state="closed";}});
}
