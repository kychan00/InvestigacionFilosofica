import {accountFencePath} from "./workspace-account-fence.js";
import {workspaceDocumentPath} from "./firestore-record-codec.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";

const plain=v=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const direct=["library","workBibliographies","savedAuthors","authorIdentityDecisions","workspaceLifecycle"];
const workspace=["wsPages","wsBlocks","wsRevisions","wsOperations"];
const project=["subprojects","works","authors","notes","noteBoards","noteLinks","wsProtocol","wsConcepts","wsProblems","wsPositions","wsArguments","wsTasks","wsJournal","wsOrganization",...workspace];
const states=["purging","dataRemoved","completed"];
const segment=v=>typeof v==="string"&&v.length>0&&v!=="."&&v!==".."&&!v.includes("/")&&!/[\u0000-\u001f\u007f]/u.test(v);
const prefix=(a,b)=>a.length<b.length&&a.every((v,i)=>b[i]===v);
function validateWorker(worker,request){
 if(!worker||worker.synthetic!==true||worker.authorized!==true)fail("UNAUTHENTICATED","Worker sintético autorizado requerido.");
 if(!exact(request,["uid","operationId"]))fail("INVALID","Solicitud de worker incompatible.");
 workspaceDocumentPath(request.uid,{scopeKind:"personal"},"wsPages",request.operationId);
}
export function isAccountPurgeDescendantPath(p,uid){
 if(!Array.isArray(p)||!p.every(segment)||p[0]!=="users"||p[1]!==uid)return false;
 if(p.length===4)return direct.includes(p[2])||p[2]==="projects"||p[2]==="workspace"&&["personal","settings"].includes(p[3]);
 if(p.length===6)return p[2]==="projects"&&project.includes(p[4])||p[2]==="workspace"&&p[3]==="personal"&&workspace.includes(p[4]);
 return false;
}
function checkInventory(inv,uid){
 if(!exact(inv,["complete","unknownDescendants","leaves","hasMore"])||inv.complete!==true||inv.unknownDescendants!==false||
 !Array.isArray(inv.leaves)||inv.leaves.length>50||typeof inv.hasMore!=="boolean"||inv.hasMore&&!inv.leaves.length)
 fail("INVALID","Inventario global no verificable.");
 const paths=[],seen=new Set();
 for(const row of inv.leaves){
  if(!exact(row,["path","exists","descendantsEmpty"])||row.exists!==true||row.descendantsEmpty!==true||!isAccountPurgeDescendantPath(row.path,uid))fail("INVALID","Descendiente no autorizado o no vacío.");
  const key=JSON.stringify(row.path);if(seen.has(key))fail("INVALID","Descendiente duplicado.");
  seen.add(key);paths.push([...row.path]);
 }
 if(paths.some(a=>paths.some(b=>prefix(a,b))))fail("INVALID","No eliminar padre y descendiente en el mismo lote.");
 return paths;
}
function checkFence(f,op){
 if(!exact(f,["schemaVersion","operationId","state","createdAt","updatedAt"])||f.schemaVersion!==1||f.operationId!==op||!states.includes(f.state))
 fail("CONFLICT","Bloqueo global no verificable.");
}
function externalComplete(e){
 if(e===null)return false;
 if(!exact(e,["authAbsent","sessionsRevoked","externalDataCleared"])||!Object.values(e).every(v=>typeof v==="boolean"))fail("INVALID","Evidencia externa incompatible.");
 return e.authAbsent&&e.sessionsRevoked&&e.externalDataCleared;
}
// Pure planner. Inventory must be a trusted, complete traversal including
// missing parents and unknown subcollections, under a proven write fence.
// No credentials, SDK, external deletions or user-provided paths.
export function planAccountPurgeStep({worker,request,observation}){
 validateWorker(worker,request);
 if(!exact(observation,["fence","account","inventory","external"]))fail("INVALID","Observación de purga incompleta.");
 const {uid,operationId}=request,{fence,account,inventory,external}=observation;
 const path=accountFencePath(uid),user=["users",uid];
 checkFence(fence,operationId);
 if(account!==null&&!plain(account))fail("INVALID","Perfil observado incompatible.");
 const paths=checkInventory(inventory,uid);
 const result=(state,nextAction,writes)=>freeze({protocol:"account-purge-step-v1",authorized:false,state,nextAction,writes});
 if(fence.state==="completed"){
  if(account!==null||paths.length||inventory.hasMore)fail("CONFLICT","Cuenta reaparecida; revisión requerida.");
  return result("completed",null,[]);
 }
 if(fence.state==="purging"){
  if(external!==null)fail("INVALID","No procesar evidencia externa antes de eliminar los datos.");
  if(paths.length)return result("purging","scanAgain",paths.map(path=>({method:"delete",path})));
  // A fresh empty scan is required after the last nonempty batch.
  return result("dataRemoved","verifyExternal",[
   ...(account===null?[]:[{method:"delete",path:user}]),
   {method:"update",path,fields:{state:"dataRemoved"},serverTimestampFields:["updatedAt"]}
  ]);
 }
 if(account!==null||paths.length||inventory.hasMore)fail("CONFLICT","Datos reaparecidos; no eliminar identidad.");
 if(!externalComplete(external))return result("dataRemoved","verifyExternal",[]);
 return result("completed",null,[{method:"update",path,fields:{state:"completed"},serverTimestampFields:["updatedAt"]}]);
}
// Only the synthetic harness can supply these trusted ports. An actual
// operator identity, distributed fencing and external cleanup are NOT
// implemented. External evidence is read-only, not an Auth delete call.
export function createSyntheticAccountPurgeWorker({synthetic,authorizeWorker,runTransaction}={}){
 if(synthetic!==true||typeof authorizeWorker!=="function"||typeof runTransaction!=="function")fail("INVALID","Puerto de worker sintético requerido.");
 async function step(request,credential){
  if(!exact(request,["uid","operationId"]))fail("INVALID","Solicitud de worker incompatible.");
  const cmd=freeze({...request}),worker=await authorizeWorker(credential,cmd);
  validateWorker(worker,cmd);
  const attempts=new Set();let staged=false;
  try{
   const result=await runTransaction(async tx=>{
    if(!tx||typeof tx.get!=="function"||typeof tx.inspectAccountDescendants!=="function"||typeof tx.inspectExternalCompletion!=="function"||typeof tx.stageWrites!=="function")fail("INVALID","Puerto de worker incompleto.");
    const fence=await tx.get(accountFencePath(cmd.uid));checkFence(fence,cmd.operationId);
    const account=await tx.get(["users",cmd.uid]),inventory=await tx.inspectAccountDescendants(["users",cmd.uid],{limit:50});
    const external=fence.state==="dataRemoved"?await tx.inspectExternalCompletion(cmd.uid,cmd.operationId):null;
    const p=planAccountPurgeStep({worker,request:cmd,observation:{fence,account,inventory,external}});
    if(p.writes.length){staged=true;await tx.stageWrites(p.writes);}
    const summary=freeze({synthetic:true,state:p.state,nextAction:p.nextAction,writeCount:p.writes.length});
    attempts.add(summary);return summary;
   });
   if(!attempts.has(result))fail("ACK_UNKNOWN","Confirmación de worker no verificable.");
   return result;
  }catch(error){if(staged)fail("ACK_UNKNOWN","Paso no confirmado; volver a consultar el mismo trabajo.");throw error;}
 }
 return Object.freeze({step});
}
