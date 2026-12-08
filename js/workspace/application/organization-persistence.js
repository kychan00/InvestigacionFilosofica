import {createSyntheticResearchOrganization,validateOrganizationArchive} from "./research-organization.js";
import {workspaceDocumentPath,decodeWorkspaceRoot} from "./firestore-record-codec.js";
import {assertAccountUnfenced} from "./workspace-account-fence.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

export const ORGANIZATION_COLLECTIONS=Object.freeze(["wsOrganization","wsTasks","wsJournal"]);
export const ORGANIZATION_MAX_DOCUMENTS=2501;
const MAX_OPERATIONS=1000,MAX_TASKS=500,MAX_JOURNAL=1000;
const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,k)=>plain(v)&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const stamp=v=>exact(v,["seconds","nanoseconds"])&&Number.isSafeInteger(v.seconds)&&v.seconds>=0&&v.seconds<=253402300799&&Number.isSafeInteger(v.nanoseconds)&&v.nanoseconds>=0&&v.nanoseconds<1000000000;
const counter=(v,max)=>Number.isSafeInteger(v)&&v>=1&&v<=max;
const byteSize=v=>new TextEncoder().encode(JSON.stringify(v)).length;
const empty=()=>({schemaVersion:1,revision:0,tasks:[],journal:[]});
export function organizationPath(uid,scope,collection,id){
 const root=workspaceDocumentPath(uid,scope,"wsPages",id).slice(0,-2);
 if(scope.scopeKind!=="project"||!ORGANIZATION_COLLECTIONS.includes(collection))fail("INVALID","Organización de proyecto requerida.");
 return Object.freeze([...root,collection,id]);
}
function identity(actor,request){
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 organizationPath(actor.uid,request.scope,"wsOrganization",request.expectedActivationId);
 return {uid:actor.uid,scope:request.scope};
}
function operation(cmd){
 const common=["kind","expectedRevision"];
 const specific={createTask:["id","title","detail","dueOn"],reviseTask:["id","expectedTaskRevision","data"],addReflection:["body","day"]};
 if(!plain(cmd)||!Object.hasOwn(specific,cmd.kind)||!exact(cmd,[...common,...specific[cmd.kind]])||!Number.isSafeInteger(cmd.expectedRevision)||cmd.expectedRevision<0||cmd.expectedRevision>MAX_OPERATIONS)fail("INVALID","Operación de organización incompatible.");
 if(cmd.kind==="reviseTask"&&!counter(cmd.expectedTaskRevision,MAX_OPERATIONS))fail("INVALID","Revisión de tarea incompatible.");
 if(byteSize(cmd)>12000)fail("LIMIT","Operación de organización fuera del presupuesto.");
 return cmd;
}
function mutate(model,cmd){
 const {kind,...args}=operation(cmd);
 return model[kind](args);
}
function context(actor,request,obs){
 const {uid,scope}=identity(actor,request);
 if(!exact(obs,["account","accountFence","scopeFence","root","complete","records"])||obs.complete!==true||!Array.isArray(obs.records)||obs.records.length>ORGANIZATION_MAX_DOCUMENTS)fail("LIMIT","Inventario de organización incompleto.");
 assertAccountUnfenced(obs.accountFence);
 if(obs.scopeFence!==null||!plain(obs.account)||obs.account.purging===true||obs.account.deleting===true||obs.account.status==="purging"||obs.root===null)fail("NOT_FOUND","Ámbito no disponible.");
 const root=decodeWorkspaceRoot(scope,obs.root);
 if(obs.root.workspaceActivationId!==request.expectedActivationId)fail("CONFLICT","Activación de organización cambió.");
 const tasks=[],journal=[],operations=new Map(),byRevision=new Map(),seen=new Set();
 let head=null,receiptBytes=0;
 for(const item of obs.records){
  if(!exact(item,["collection","id","data"])||!plain(item.data))fail("INVALID","Documento de organización incompatible.");
  const path=organizationPath(uid,scope,item.collection,item.id),key=JSON.stringify(path),d=item.data;
  if(seen.has(key)||d.schemaVersion!==1||d.activationId!==request.expectedActivationId)fail("INVALID","Identidad de organización incompatible.");
  seen.add(key);
  const common=["schemaVersion","activationId"];
  if(item.collection==="wsTasks"){
   if(!exact(d,[...common,"order","row","updatedAt"])||!exact(d.row,["id","revision","data"])||d.row.id!==item.id||!counter(d.order,MAX_TASKS)||!stamp(d.updatedAt))fail("INVALID","Tarea física incompatible.");
   tasks.push({order:d.order,row:d.row});
  }else if(item.collection==="wsJournal"){
   if(!exact(d,[...common,"entry","createdAt"])||!counter(d.entry?.sequence,MAX_JOURNAL)||item.id!=="j"+d.entry.sequence||!stamp(d.createdAt))fail("INVALID","Entrada física incompatible.");
   journal.push(d.entry);
  }else if(item.id==="head"){
   if(!exact(d,[...common,"revision","updatedAt"])||!counter(d.revision,MAX_OPERATIONS)||!stamp(d.updatedAt))fail("INVALID","Cabecera de organización incompatible.");
   head=d;
  }else{
   if(!exact(d,[...common,"operationId","revision","command","createdAt"])||!counter(d.revision,MAX_OPERATIONS)||!stamp(d.createdAt)||item.id!=="op-"+d.operationId)fail("INVALID","Recibo de organización incompatible.");
   organizationPath(uid,scope,"wsOrganization",d.operationId);
   operation(d.command);
   if(d.command.expectedRevision!==d.revision-1||operations.has(d.operationId)||byRevision.has(d.revision))fail("INVALID","Recibo de organización duplicado o discontinuo.");
   receiptBytes+=byteSize(d.command);if(receiptBytes>4*1024*1024)fail("LIMIT","Historial de operaciones fuera del presupuesto.");
   operations.set(d.operationId,d);byRevision.set(d.revision,d);
  }
 }
 if(obs.records.length&&!head||head&&operations.size!==head.revision)fail("INVALID","Historial de organización incompleto.");
 tasks.sort((a,b)=>a.order-b.order);journal.sort((a,b)=>a.sequence-b.sequence);
 if(tasks.some((t,i)=>t.order!==i+1))fail("INVALID","Orden de tareas incompatible.");
 const state=validateOrganizationArchive({schemaVersion:1,revision:head?.revision??0,tasks:tasks.map(t=>t.row),journal});
 // Replay bounded operations from the empty model. It proves the materialized
 // tasks and journal agree, without inventing events from metadata changes.
 const model=createSyntheticResearchOrganization({uid,scope});
 try{
  for(let i=1;i<=state.revision;i++){
   const op=byRevision.get(i);if(!op)fail("INVALID","Falta operación de organización.");
   mutate(model,op.command);
   if(model.exportState().revision!==i)fail("INVALID","Recibo sin cambio real.");
  }
  if(!equal(model.exportState(),state))fail("INVALID","Materialización de organización divergente.");
  return {uid,scope,root,model,state,operations,receiptBytes,stored:head!==null};
 }catch(error){model.close();throw error;}
}
export function readPersistedOrganization({actor,request,observation}){
 if(!exact(request,["scope","expectedActivationId"]))fail("INVALID","Lectura de organización incompatible.");
 const c=context(actor,request,observation);
 try{return freeze({state:c.state,writable:c.root.writable});}finally{c.model.close();}
}
export function planPersistedOrganizationMutation({actor,request,observation}){
 if(!exact(request,["scope","expectedActivationId","operationId","command"]))fail("INVALID","Edición de organización incompatible.");
 const {uid,scope}=identity(actor,request);
 organizationPath(uid,scope,"wsOrganization",request.operationId);
 operation(request.command);
 const c=context(actor,request,observation);
 try{
  const prior=c.operations.get(request.operationId);
  const result=(revision,writes,replayed=false)=>freeze({protocol:"organization-mutation-v1",authorized:false,revision,currentRevision:writes.length?revision:c.state.revision,replayed,writes});
  if(prior){if(!equal(prior.command,request.command))fail("CONFLICT","Identificador de operación reutilizado.");return result(prior.revision,[],true);}
  if(!c.root.writable)fail("READ_ONLY","Proyecto no editable.");
  const before=c.state;mutate(c.model,request.command);const after=c.model.exportState();
  if(after.revision===before.revision)return result(before.revision,[]);
  if(after.revision>MAX_OPERATIONS||c.receiptBytes+byteSize(request.command)>4*1024*1024)fail("LIMIT","Historial de organización lleno.");
  const base={schemaVersion:1,activationId:request.expectedActivationId},path=(collection,id)=>organizationPath(uid,scope,collection,id);
  const writes=[];
  for(let i=0;i<after.tasks.length;i++){
   const row=after.tasks[i],old=before.tasks[i];
   if(!equal(row,old))writes.push({method:old?"update":"create",path:path("wsTasks",row.id),fields:{...base,order:i+1,row},serverTimestampFields:["updatedAt"]});
  }
  for(const entry of after.journal.slice(before.journal.length))writes.push({method:"create",path:path("wsJournal","j"+entry.sequence),fields:{...base,entry},serverTimestampFields:["createdAt"]});
  writes.push({method:"create",path:path("wsOrganization","op-"+request.operationId),fields:{...base,operationId:request.operationId,revision:after.revision,command:structuredClone(request.command)},serverTimestampFields:["createdAt"]},
   {method:c.stored?"update":"create",path:path("wsOrganization","head"),fields:{...base,revision:after.revision},serverTimestampFields:["updatedAt"]});
  if(writes.length>4||observation.records.length+writes.filter(w=>w.method==="create").length>ORGANIZATION_MAX_DOCUMENTS)fail("LIMIT","Lote de organización fuera del presupuesto.");
  return result(after.revision,writes);
 }finally{c.model.close();}
}
