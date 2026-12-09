import {workspaceDocumentPath} from "./firestore-record-codec.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
import {assessFirestoreRuleBudget} from "./firestore-operation-budget.js";
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
export function accountFencePath(uid){
 workspaceDocumentPath(uid,{scopeKind:"personal"},"wsPages","account-fence");
 return Object.freeze(["workspaceAccountLifecycle",uid]);
}
// Absence must be an explicit null from a trusted transaction, not missing
// observation. Any existing record, including malformed or terminal, fences.
export function assertAccountUnfenced(record){
 if(record!==null)fail("NOT_FOUND","Cuenta no disponible durante eliminación.");
}
export async function readAccountFence(tx,uid){
 assertAccountUnfenced(await tx.get(accountFencePath(uid)));
}
// Start only: no account, Auth, or descendant deletion. The fence itself
// is the private job, outside users/{uid}, and must be read in every writer.
export function planAccountPurgeStart({actor,request,now,observation}){
 if(!actor||actor.emailVerified!==true||actor.revocationChecked!==true||!Number.isSafeInteger(now)||!Number.isSafeInteger(actor.authTime)||actor.authTime<0||now<actor.authTime||now-actor.authTime>300000)fail("UNAUTHENTICATED","Autenticación reciente requerida.");
 if(!exact(request,["operationId","confirmation","backupOffered"])||request.confirmation!=="ELIMINAR MI CUENTA DEFINITIVAMENTE"||request.backupOffered!==true)fail("INVALID","Confirmación explícita de cuenta requerida.");
 workspaceDocumentPath(actor.uid,{scopeKind:"personal"},"wsPages",request.operationId);
 if(!exact(observation,["account","fence"]))fail("INVALID","Observación de cuenta incompleta.");
 const path=accountFencePath(actor.uid),f=observation.fence;
 if(f!==null){
  if(!exact(f,["schemaVersion","operationId","state","createdAt","updatedAt"])||f.schemaVersion!==1||f.operationId!==request.operationId||!["purging","dataRemoved","completed"].includes(f.state))fail("CONFLICT","Eliminación de cuenta ya registrada.");
  return freeze({protocol:"account-purge-start-v1",authorized:false,state:f.state,writes:[]});
 }
 if(!observation.account||typeof observation.account!=="object"||Array.isArray(observation.account)||observation.account.deleting===true||observation.account.purging===true)fail("NOT_FOUND","Cuenta no disponible.");
 return freeze({protocol:"account-purge-start-v1",authorized:false,state:"purging",writes:[{method:"create",path,fields:{schemaVersion:1,operationId:request.operationId,state:"purging"},serverTimestampFields:["createdAt","updatedAt"]}]});
}
// Worst-case counts for the successful, narrow candidate branches only.
// Each write adds one exists(account fence); do not assume cache reuse.
// These are arithmetic estimates, not a compiled or measured rules proof.
export function accountFencedRuleBudget(kind,{depth=1,writes=1,scopeFence=false}={}){
 if(typeof scopeFence!=="boolean"||!Number.isSafeInteger(depth)||depth<1||depth>9||!Number.isSafeInteger(writes)||writes<1||writes>500)throw new RangeError("Presupuesto inválido.");
 // scopeFence=true accounts for the additional scope tombstone lookup.
 const scoped=scopeFence&&kind!=="legacyLedger";
 const row=(kind,get,exists,getAfter)=>({kind,get,exists:exists+1+(scoped?1:0),getAfter});
 let operations;
 switch(kind){
  case "save":operations=[row("block",0,0,1+depth)];break;
  case "named":operations=[row("checkpoint",0,0,2+depth)];break;
  case "restoreCheckpoint":operations=[row("block",1,1,2+depth),row("checkpoint",1,0,2)];break;
  case "freePage":operations=[row("root",0,1,1),row("page",1,0,depth)];break;
  case "emptyBlock":operations=[row("page",0,1,2),row("block",1,0,2)];break;
  case "blockStatus":operations=[row("block",1,1,3),row("page",1,1,2),row("checkpoint",1,0,2)];break;
  case "legacyLedger":operations=Array.from({length:writes},()=>row("legacy",0,0,0));break;
  case "legacyLinks":operations=Array.from({length:writes},()=>row("legacy",0,0,1));break;
  default:throw new TypeError("Operación desconocida.");
 }
 return assessFirestoreRuleBudget({operations});
}
