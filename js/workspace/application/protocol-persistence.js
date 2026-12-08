import {createSyntheticResearchProtocol} from "../domain/research-protocol.js";
import {workspaceDocumentPath,decodeWorkspaceRoot} from "./firestore-record-codec.js";
import {assertAccountUnfenced} from "./workspace-account-fence.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const stamp=v=>exact(v,["seconds","nanoseconds"])&&Number.isSafeInteger(v.seconds)&&v.seconds>=0&&v.seconds<=253402300799&&Number.isSafeInteger(v.nanoseconds)&&v.nanoseconds>=0&&v.nanoseconds<1000000000;
const cap=50;
export function protocolPersistencePath(uid,scope,id){
 const p=workspaceDocumentPath(uid,scope,"wsPages",id);
 if(scope.scopeKind!=="project")fail("INVALID","El protocolo pertenece a un proyecto.");
 return Object.freeze([...p.slice(0,-2),"wsProtocol",id]);
}
function identity(actor,request){
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 protocolPersistencePath(actor.uid,request.scope,request.expectedActivationId);
 return {uid:actor.uid,scope:request.scope};
}
function context(actor,request,observation){
 const {uid,scope}=identity(actor,request);
 if(!exact(observation,["account","accountFence","scopeFence","root","complete","records"])||observation.complete!==true||!Array.isArray(observation.records)||observation.records.length>cap+1)fail("INVALID","Inventario de protocolo incompleto.");
 assertAccountUnfenced(observation.accountFence);
 if(observation.scopeFence!==null||!plain(observation.account)||observation.account.purging===true||observation.account.deleting===true)fail("NOT_FOUND","Ámbito no disponible.");
 if(observation.root===null)fail("NOT_FOUND","Proyecto no disponible.");
 const root=decodeWorkspaceRoot(scope,observation.root);
 if(observation.root.workspaceActivationId!==request.expectedActivationId)fail("CONFLICT","Identidad de activación cambió.");
 // The existing Project remains the authority for this live question.
 const project={uid,id:scope.projectId,synthetic:true,researchQuestion:observation.root.researchQuestion??null};
 const records=new Map();
 for(const r of observation.records){
  if(!exact(r,["id","data"])||records.has(r.id))fail("INVALID","Registro de protocolo duplicado o inválido.");
  protocolPersistencePath(uid,scope,r.id);records.set(r.id,r.data);
 }
 let model,ops=new Map(),stored=records.size!==0;
 try{
  if(!stored)model=createSyntheticResearchProtocol({uid,scope,project});
  else{
   const head=records.get("head");
   if(!exact(head,["schemaVersion","activationId","revision","updatedAt"])||head.schemaVersion!==1||head.activationId!==request.expectedActivationId||!Number.isSafeInteger(head.revision)||head.revision<1||head.revision>=cap||!stamp(head.updatedAt)||records.size!==head.revision+2)fail("INVALID","Cabecera de protocolo incompatible.");
   let liveHistory=false;
   for(let i=0;i<=head.revision;i++){
    const row=records.get("r"+i);
    const imported=Object.hasOwn(row??{},"importedArchive");
    if(!exact(row,["schemaVersion","revision","state","operationId","createdAt",...(imported?["importedArchive"]:[])])||row.schemaVersion!==1||row.revision!==i||!stamp(row.createdAt)||imported&&(i===0||row.importedArchive!==true||row.operationId!==null||liveHistory))fail("INVALID","Historial de protocolo incompleto.");
    if(i===0){
     if(row.operationId!==null)fail("INVALID","Revisión inicial incompatible.");
     model=createSyntheticResearchProtocol({uid,scope,project}); 
     if(!equal(model.get().state,row.state))fail("INVALID","Estado inicial de protocolo incompatible.");
    }else{
     if(!imported){
      liveHistory=true;protocolPersistencePath(uid,scope,row.operationId);
      if(ops.has(row.operationId))fail("INVALID","Operación de protocolo duplicada.");
     }
     const next=model.revise({expectedRevision:i-1,state:row.state});
     if(next.revision!==i||!equal(next.state,row.state))fail("INVALID","Historial de protocolo no canónico.");
     if(!imported)ops.set(row.operationId,next);
    }
   }
  }
  return {uid,scope,root,project,model,ops,stored};
 }catch(error){model?.close();throw error;}
}
function readResult(c){
 return freeze({current:c.model.get(),history:c.model.history(),question:c.model.question(c.project),writable:c.root.writable});
}
export function readPersistedProtocol({actor,request,observation}){
 if(!exact(request,["scope","expectedActivationId"]))fail("INVALID","Lectura de protocolo incompatible.");
 const c=context(actor,request,observation);
 try{return readResult(c);}finally{c.model.close();}
}
export function planPersistedProtocolRevision({actor,request,observation}){
 if(!exact(request,["scope","expectedActivationId","operationId","expectedRevision","state"])||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<0)fail("INVALID","Edición de protocolo incompatible.");
 protocolPersistencePath(actor?.uid,request.scope,request.operationId);
 const c=context(actor,request,observation);
 try{
  const current=c.model.get(),prior=c.ops.get(request.operationId);
  const result=(row,writes,replayed=false)=>freeze({protocol:"protocol-revision-v1",authorized:false,status:"confirmed",revision:row.revision,state:row.state,currentRevision:writes.length?row.revision:current.revision,replayed,writes});
  if(prior){
   // Reconstruct the original revision from its previous state; normalized
   // payloads must match, even if later edits exist. Historical ack is not
   // evidence that this is still the current protocol.
   if(request.expectedRevision!==prior.revision-1)fail("CONFLICT","Identificador de operación reutilizado.");
   const replay=createSyntheticResearchProtocol({uid:c.uid,scope:c.scope,project:c.project});
   try{
    for(const row of c.model.history().slice(1,prior.revision))replay.revise({expectedRevision:row.revision-1,state:row.state});
    const observed=replay.revise({expectedRevision:request.expectedRevision,state:request.state});
    if(!equal(observed,prior))fail("CONFLICT","Identificador de operación reutilizado.");
   }finally{replay.close();}
   return result(prior,[],true);
  }
  if(!c.root.writable)fail("READ_ONLY","Proyecto no editable.");
  const next=c.model.revise({expectedRevision:request.expectedRevision,state:request.state});
  if(next===current)return result(next,[]);
  const path=id=>protocolPersistencePath(c.uid,c.scope,id);
  const revisionWrite=(row,operationId)=>({method:"create",path:path("r"+row.revision),fields:{schemaVersion:1,revision:row.revision,state:row.state,operationId},serverTimestampFields:["createdAt"]});
  const writes=[
   ...(!c.stored?[revisionWrite(current,null)]:[]),
   revisionWrite(next,request.operationId),
   {method:c.stored?"update":"create",path:path("head"),fields:{schemaVersion:1,activationId:request.expectedActivationId,revision:next.revision},serverTimestampFields:["updatedAt"]}
  ];
  return result(next,writes);
 }finally{c.model.close();}
}
