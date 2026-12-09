// Admin SDK read-only lab adapter. Not a production worker or endpoint.
import {Firestore} from "firebase-admin/firestore";
import {createFencedDescendantScanner} from "./workspace-descendant-scan.mjs";
import {accountFencePath} from "../../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath} from "../../../js/workspace/application/workspace-lifecycle-plan.js";
import {workspaceDocumentPath} from "../../../js/workspace/application/firestore-record-codec.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";

const uid="alice",credential="verified-alice-fixture";
const stamp=s=>s.exists?JSON.stringify([s.updateTime?.seconds,s.updateTime?.nanoseconds]):null;
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function createWorkspaceInventoryEmulator(projectId){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only loopback demo Firestore allowed");
 const db=new Firestore({projectId,host,ssl:false});
 let closed=false;
 const ref=p=>db.doc(p.join("/"));
 const guard=token=>{
  if(closed)fail("SESSION_ENDED","Inventario de laboratorio cerrado.");
  if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");
 };
 const scanner=createFencedDescendantScanner({port:{
  listCollections:async p=>(await ref(p).listCollections()).map(c=>c.path.split("/")),
  listDocuments:async p=>(await db.collection(p.join("/")).listDocuments()).map(d=>d.path.split("/")),
  exists:async p=>(await ref(p).get()).exists
 }});
 function requireFence(s,op,states){
  const d=s.data();
  if(!s.exists||d.schemaVersion!==1||d.operationId!==op||!states.includes(d.state)||!s.updateTime)fail("CONFLICT","Bloqueo de eliminación no verificable.");
  return d;
 }
 // Metadata listing is not a transactional snapshot. Verify the fence
 // before/after, and never use these results to authorize deletion. A real
 // worker must serialize privileged writers and recheck the plan/leaf versions.
 async function inspectAccount(request,token){
  guard(token);
  if(!exact(request,["operationId"]))fail("INVALID","Solicitud de inventario incompatible.");
  const op=request.operationId;
  workspaceDocumentPath(uid,{scopeKind:"personal"},"wsPages",op);
  const f=ref(accountFencePath(uid)),before=await f.get();
  requireFence(before,op,["purging","dataRemoved","completed"]);
  const result=await scanner.account(uid);
  const after=await f.get();
  guard(token);requireFence(after,op,["purging","dataRemoved","completed"]);
  if(stamp(before)!==stamp(after))fail("CONFLICT","Bloqueo cambió durante inventario.");
  return result;
 }
 async function inspectScope(request,token){
  guard(token);
  if(!exact(request,["scope","operationId","activationId"]))fail("INVALID","Solicitud de inventario incompatible.");
  const {scope,operationId,activationId}=structuredClone(request);
  const root=ref(workspaceDocumentPath(uid,scope,"wsPages",operationId).slice(0,-2));
  workspaceDocumentPath(uid,scope,"wsPages",activationId);
  const af=ref(accountFencePath(uid)),sf=ref(workspaceLifecyclePath(uid,scope));
  async function observe(){
   const [account,fence,r]=await db.getAll(af,sf,root);
   if(account.exists)fail("NOT_FOUND","Cuenta bloqueada.");
   const job=requireFence(fence,operationId,["purging","completed"]);
   if(job.activationId!==activationId)fail("CONFLICT","Activación incompatible.");
   const d=r.data();
   if(job.state==="purging"&&(!r.exists||d.purging!==true||d.purgeOperationId!==operationId||d.workspaceActivationId!==activationId)||
      job.state==="completed"&&r.exists)fail("CONFLICT","Raíz incompatible con el trabajo.");
   return [stamp(fence),stamp(r)];
  }
  const before=await observe(),result=await scanner.scope(uid,scope),after=await observe();
  guard(token);
  if(JSON.stringify(before)!==JSON.stringify(after))fail("CONFLICT","Ámbito cambió durante inventario.");
  return result;
 }
 return Object.freeze({inspectAccount,inspectScope,async close(){if(!closed){closed=true;await db.terminate();}}});
}
