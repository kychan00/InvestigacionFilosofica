import {workspaceDocumentPath,decodeWorkspaceRoot} from "./firestore-record-codec.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
import {workspaceLifecyclePath} from "./workspace-lifecycle-plan.js";
import {readAccountFence} from "./workspace-account-fence.js";

const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const markerFields=["workspaceVersion","treeRevision","lastTreeOperationId","lastTreePageId","workspaceActivationId","workspaceActivatedAt","workspaceRestoreDigest","workspaceRestoreOperationId"];
const legacyCollections=new Set(["subprojects","works","authors","notes","noteBoards","noteLinks"]);
const timestamp=v=>exact(v,["seconds","nanoseconds"])&&Number.isSafeInteger(v.seconds)&&v.seconds>=0&&v.seconds<=253402300799&&Number.isSafeInteger(v.nanoseconds)&&v.nanoseconds>=0&&v.nanoseconds<1000000000;
function available(d){
 return plain(d)&&(!Object.hasOwn(d,"deleting")||d.deleting===false)&&(!Object.hasOwn(d,"purging")||d.purging===false)&&d.status!=="purging";
}
export function validateWorkspaceActivation({actor,request}){
 if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 if(!exact(request,["scope","operationId"]))fail("INVALID","Solicitud de activación incompatible.");
 return workspaceDocumentPath(actor.uid,request.scope,"wsPages",request.operationId).slice(0,-2);
}
// All observations must be obtained from a trusted port, not the browser.
// In particular a normal document query cannot prove absence of orphan
// descendants. The complete descendant inventory is an explicit gate.
export function planWorkspaceActivation({actor,request,observation}){
 const path=validateWorkspaceActivation({actor,request}),{scope,operationId}=request;
 if(!exact(observation,["account","root","inventory","lifecycle"]))fail("INVALID","Observación de activación incompatible.");
 if(!available(observation.account))fail("NOT_FOUND","Cuenta no disponible.");
 if(observation.lifecycle!==null)fail("CONFLICT","Identidad de ámbito reservada por eliminación.");
 const personal=scope.scopeKind==="personal",root=observation.root;
 const marked=root!==null&&plain(root)&&(personal||markerFields.some(k=>Object.hasOwn(root,k)));
 if(root!==null&&!available(root))fail("NOT_FOUND","Ámbito no disponible.");
 if(marked){
  const decoded=decodeWorkspaceRoot(scope,root);
  if(!Object.hasOwn(root,"workspaceActivationId")||!timestamp(root.workspaceActivatedAt))fail("CONFLICT","Ámbito marcado sin recibo de activación verificable.");
  workspaceDocumentPath(actor.uid,scope,"wsPages",root.workspaceActivationId);
  return freeze({protocol:"workspace-activation-v1",authorized:false,scope:{...scope},operationId,
    status:root.workspaceActivationId===operationId?"replayed":"alreadyActive",treeRevision:decoded.treeRevision,writes:[]});
 }
 if(!personal){
  if(root===null)fail("NOT_FOUND","Proyecto existente requerido.");
  if(root.status!=="active")fail("READ_ONLY","Active el proyecto antes de incorporar el Workspace.");
 }else if(root!==null)fail("CONFLICT","Raíz personal incompatible.");
 const inventory=observation.inventory;
 if(!exact(inventory,["complete","nonemptyCollections","hasNestedDescendants"])||
 inventory.complete!==true||inventory.hasNestedDescendants!==false||!Array.isArray(inventory.nonemptyCollections)||
 inventory.nonemptyCollections.some(v=>typeof v!=="string")||new Set(inventory.nonemptyCollections).size!==inventory.nonemptyCollections.length)
 fail("INVALID","Inventario de descendientes no verificable.");
 if(inventory.nonemptyCollections.some(k=>personal||!legacyCollections.has(k)))
 fail("CONFLICT","Descendientes preexistentes o desconocidos; requiere revisión.");
 const fields=personal?{schemaVersion:1,status:"active",treeRevision:1,workspaceActivationId:operationId}:
   {workspaceVersion:1,treeRevision:1,workspaceActivationId:operationId};
 return freeze({protocol:"workspace-activation-v1",authorized:false,scope:{...scope},operationId,status:"prepared",treeRevision:1,
  writes:[{method:personal?"create":"update",path,fields,serverTimestampFields:personal?["createdAt","updatedAt","workspaceActivatedAt"]:["updatedAt","workspaceActivatedAt"]}]});
}
// Synthetic lifecycle port deliberately separate from ordinary mutations.
// Never expose this factory as a callable endpoint. The injected scan is
// required to account for descendants even below absent documents.
export function createSyntheticWorkspaceActivator({synthetic,authorize,runTransaction}={}){
 if(synthetic!==true||typeof authorize!=="function"||typeof runTransaction!=="function")fail("INVALID","Puerto de activación sintético requerido.");
 async function activate(request,credential){
  if(!exact(request,["scope","operationId"]))fail("INVALID","Solicitud de activación incompatible.");
  const cmd=freeze(JSON.parse(JSON.stringify(request)));
  const identity=await authorize(credential,cmd.scope);
  if(!identity||identity.emailVerified!==true||identity.allowed!==true)fail("UNAUTHENTICATED","Acceso no autorizado.");
  const actor={uid:identity.uid,emailVerified:true},path=validateWorkspaceActivation({actor,request:cmd});
  const attempts=new Set();let staged=false;
  try{
   const result=await runTransaction(async tx=>{
    if(!tx||typeof tx.get!=="function"||typeof tx.inspectDescendants!=="function"||typeof tx.stageWrites!=="function")fail("INVALID","Puerto de activación incompleto.");
    await readAccountFence(tx,actor.uid);
    const account=await tx.get(["users",actor.uid]),root=await tx.get(path),lifecycle=await tx.get(workspaceLifecyclePath(actor.uid,cmd.scope));
    // The synthetic port reports the complete scan; a production port
    // needs a separate proven fence against concurrent writers/orphans.
    const inventory=await tx.inspectDescendants(path);
    const plan=planWorkspaceActivation({actor,request:cmd,observation:{account,root,inventory,lifecycle}});
    if(plan.writes.length){staged=true;await tx.stageWrites(plan.writes);}
    const summary=freeze({synthetic:true,status:plan.status==="prepared"?"activated":plan.status,operationId:cmd.operationId,scope:{...cmd.scope},treeRevision:plan.treeRevision});
    attempts.add(summary);return summary;
   });
   if(!attempts.has(result))fail("ACK_UNKNOWN","Confirmación de activación no verificable.");
   return result;
  }catch(error){if(staged)fail("ACK_UNKNOWN","Activación no confirmada; consulte el mismo ámbito.");throw error;}
 }
 return Object.freeze({activate});
}
