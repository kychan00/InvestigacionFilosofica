import {workspaceDocumentPath,decodeWorkspaceRoot} from "./firestore-record-codec.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
import {assertAccountUnfenced} from "./workspace-account-fence.js";
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const workspaceCollections=["wsPages","wsBlocks","wsRevisions","wsOperations"];
const legacyCollections=["subprojects","works","authors","notes","noteBoards","noteLinks"];
const samePath=(a,b)=>Array.isArray(a)&&a.length===b.length&&a.every((x,i)=>x===b[i]);
const available=a=>plain(a)&&a.get===undefined&&(!Object.hasOwn(a,"deleting")||a.deleting===false)&&(!Object.hasOwn(a,"purging")||a.purging===false)&&a.status!=="purging";
function rootPath(actor,scope,operationId){
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 return workspaceDocumentPath(actor.uid,scope,"wsPages",operationId).slice(0,-2);
}
// Reserved private service-only record outside the scope being removed.
// Its existence permanently fences this scope ID until a new epoch policy
// is approved. No client gets read/write access in candidate rules.
export function workspaceLifecyclePath(uid,scope){
 workspaceDocumentPath(uid,scope,"wsPages","lifecycle");
 return Object.freeze(["users",uid,"workspaceLifecycle",scope.scopeKind==="personal"?"personal":"project-"+scope.projectId]);
}
// An existing scope tombstone, even malformed or completed, is authoritative.
// It must be read transactionally before service operations; root existence
// alone is not proof of a live scope after a purge.
export async function readWorkspaceUnfenced(tx,uid,scope){
 if(await tx.get(workspaceLifecyclePath(uid,scope))!==null)fail("NOT_FOUND","Ámbito bloqueado por eliminación.");
}
function validActivation(actor,scope,id){workspaceDocumentPath(actor.uid,scope,"wsPages",id);}
function verifyRoot(actor,scope,root,activationId){
 validActivation(actor,scope,activationId);
 if(!plain(root)||root.workspaceActivationId!==activationId)fail("CONFLICT","Identidad de activación cambió.");
 return decodeWorkspaceRoot(scope,root);
}
function base({actor,request,account}){
 if(!available(account))fail("NOT_FOUND","Cuenta no disponible.");
 return rootPath(actor,request.scope,request.operationId);
}
export function planWorkspaceStatusChange({actor,request,observation}){
 if(!exact(request,["scope","operationId","activationId","expectedStatus","action"])||
 !["archive","restore"].includes(request.action)||!exact(observation,["account","root","job","accountFence"]))fail("INVALID","Cambio de estado incompatible.");
 assertAccountUnfenced(observation.accountFence);
 const path=base({actor,request,account:observation.account});
 if(observation.job!==null)fail("CONFLICT","Ámbito bloqueado por eliminación.");
 const root=verifyRoot(actor,request.scope,observation.root,request.activationId);
 if(root.status!==request.expectedStatus)fail("CONFLICT","Estado del ámbito cambió.");
 const status=request.action==="archive"?"archived":"active";
 if(request.action==="restore"&&root.status!=="archived"||request.action==="archive"&&!["active","paused","archived"].includes(root.status))fail("INVALID","Transición de estado incompatible.");
 return freeze({protocol:"workspace-status-v1",authorized:false,status,writes:root.status===status?[]:[{method:"update",path,fields:{status},serverTimestampFields:["updatedAt"]}]});
}
function purgeRequest(actor,request,now){
 if(!exact(request,["scope","operationId","activationId","confirmation","backupOffered"])||request.confirmation!=="ELIMINAR DEFINITIVAMENTE"||request.backupOffered!==true)fail("INVALID","Confirmación explícita requerida.");
 const path=rootPath(actor,request.scope,request.operationId);
 validActivation(actor,request.scope,request.activationId);
 // now/authTime supplied only by trusted clock and verified token, in ms.
 if(actor.revocationChecked!==true||!Number.isSafeInteger(now)||!Number.isSafeInteger(actor.authTime)||actor.authTime<0||now<actor.authTime||now-actor.authTime>300000)fail("UNAUTHENTICATED","Autenticación reciente requerida.");
 return path;
}
function checkJob(job,request){
 if(!exact(job,["schemaVersion","state","operationId","activationId","createdAt","updatedAt","deletedCount"])||job.schemaVersion!==1||
 !["purging","completed"].includes(job.state)||job.operationId!==request.operationId||job.activationId!==request.activationId||!Number.isSafeInteger(job.deletedCount)||job.deletedCount<0)
 fail("CONFLICT","Trabajo de eliminación incompatible.");
 return job;
}
export function planWorkspacePurgeStart({actor,request,now,observation}){
 const path=purgeRequest(actor,request,now);
 if(!exact(observation,["account","root","job","accountFence"]))fail("INVALID","Observación de eliminación incompatible.");
 assertAccountUnfenced(observation.accountFence);
 if(!available(observation.account))fail("NOT_FOUND","Cuenta no disponible.");
 const jobPath=workspaceLifecyclePath(actor.uid,request.scope);
 if(observation.job!==null){
  const job=checkJob(observation.job,request);
  if(job.state==="completed"&&observation.root!==null)fail("CONFLICT","Raíz reaparecida; revisión requerida.");
  if(job.state==="purging")assertLocked(observation.root,request);
  return freeze({protocol:"workspace-purge-v1",authorized:false,state:job.state,writes:[]});
 }
 verifyRoot(actor,request.scope,observation.root,request.activationId);
 return freeze({protocol:"workspace-purge-v1",authorized:false,state:"purging",writes:[
  {method:"update",path,fields:{purging:true,purgeOperationId:request.operationId},serverTimestampFields:["updatedAt"]},
  {method:"create",path:jobPath,fields:{schemaVersion:1,state:"purging",operationId:request.operationId,activationId:request.activationId,deletedCount:0},serverTimestampFields:["createdAt","updatedAt"]}
 ]});
}
function assertLocked(root,request){
 if(!plain(root)||root.purging!==true||root.purgeOperationId!==request.operationId||root.workspaceActivationId!==request.activationId)fail("CONFLICT","Bloqueo de eliminación no verificable.");
}
function validateInventory(inventory){
 if(!exact(inventory,["complete","paths","unknownDescendants","hasMore"])||inventory.complete!==true||inventory.unknownDescendants!==false||
 !Array.isArray(inventory.paths)||inventory.paths.length>50||typeof inventory.hasMore!=="boolean"||inventory.hasMore&&!inventory.paths.length)
 fail("INVALID","Inventario de eliminación no verificable.");
}
// Trusted worker planning only: no user-provided paths or observations.
// The port must scan all descendants (including below absent documents)
// under an effective write fence and stage each plan atomically.
export function planWorkspacePurgeStep({actor,request,observation}){
 if(!exact(request,["scope","operationId","activationId"])||!exact(observation,["root","job","inventory","accountFence"]))fail("INVALID","Paso de eliminación incompatible.");
 assertAccountUnfenced(observation.accountFence);
 const path=rootPath(actor,request.scope,request.operationId);validActivation(actor,request.scope,request.activationId);
 const job=checkJob(observation.job,request),jobPath=workspaceLifecyclePath(actor.uid,request.scope);
 if(job.state==="completed"){
  if(observation.root!==null)fail("CONFLICT","Raíz reaparecida; revisión requerida.");
  // Even after completion, a missing root does not prove absence of orphans.
  validateInventory(observation.inventory);
  if(observation.inventory.paths.length||observation.inventory.hasMore)fail("CONFLICT","Descendientes reaparecidos; revisión requerida.");
  return freeze({protocol:"workspace-purge-v1",authorized:false,state:"completed",deletedCount:job.deletedCount,writes:[]});
 }
 assertLocked(observation.root,request);validateInventory(observation.inventory);
 const {paths,hasMore}=observation.inventory,allowed=request.scope.scopeKind==="personal"?workspaceCollections:[...workspaceCollections,...legacyCollections,"wsProtocol","wsConcepts","wsProblems","wsPositions","wsArguments","wsTasks","wsJournal","wsOrganization"],seen=new Set();
 for(const p of paths){
  if(!Array.isArray(p)||p.length!==path.length+2||!samePath(p.slice(0,-2),path)||!allowed.includes(p.at(-2))||
  typeof p.at(-1)!=="string"||!p.at(-1)||p.at(-1).includes("/")||p.at(-1)==="."||p.at(-1)===".."||seen.has(JSON.stringify(p)))fail("INVALID","Descendiente fuera del alcance autorizado.");
  seen.add(JSON.stringify(p));
 }
 if(paths.length){
  const deletedCount=job.deletedCount+paths.length;
  if(!Number.isSafeInteger(deletedCount))fail("LIMIT","Contador de eliminación agotado.");
  return freeze({protocol:"workspace-purge-v1",authorized:false,state:"purging",deletedCount,writes:[
   ...paths.map(p=>({method:"delete",path:[...p]})),
   {method:"update",path:jobPath,fields:{deletedCount},serverTimestampFields:["updatedAt"]}
  ]});
 }
 if(hasMore)fail("INVALID","Inventario aún no agotado.");
 // Fresh empty inventory required in a separate transaction after the
 // last batch. Retain minimal terminal fence outside the removed root.
 return freeze({protocol:"workspace-purge-v1",authorized:false,state:"completed",deletedCount:job.deletedCount,writes:[
  {method:"delete",path},
  {method:"update",path:jobPath,fields:{state:"completed"},serverTimestampFields:["updatedAt"]}
 ]});
}
