// Destructive operations on dedicated demo emulator fixtures ONLY.
// Metadata listing is not transactional. The fixture contract excludes
// uncoordinated Admin writers; the in-process gate is NOT a distributed lease.
import {Firestore,FieldValue} from "firebase-admin/firestore";
import {createFencedDescendantScanner} from "./workspace-descendant-scan.mjs";
import {accountFencePath,planAccountPurgeStart} from "../../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath,planWorkspacePurgeStart,planWorkspacePurgeStep} from "../../../js/workspace/application/workspace-lifecycle-plan.js";
import {planAccountPurgeStep} from "../../../js/workspace/application/workspace-account-purge-plan.js";
import {workspaceDocumentPath} from "../../../js/workspace/application/firestore-record-codec.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";

const uid="alice",credential="verified-alice-fixture",actor=Object.freeze({uid,emailVerified:true,revocationChecked:true,authTime:1000});
const worker=Object.freeze({synthetic:true,authorized:true});
const active=new Set(),key=p=>JSON.stringify(p);
const exact=(o,keys)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
export function createWorkspacePurgeEmulator(projectId,{afterCommit=null}={}){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 // Deliberately narrower namespace than ordinary read/write labs.
 if(!/^demo-workspace-purge-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only dedicated loopback purge fixture allowed");
 if(afterCommit!==null&&typeof afterCommit!=="function")throw Error("Invalid fixture hook");
 const db=new Firestore({projectId,host,ssl:false}),lock=projectId;
 let closed=false,busy=false;
 const ref=p=>db.doc(p.join("/")),user=["users",uid],accountJob=accountFencePath(uid);
 function guard(token){
  if(closed)fail("SESSION_ENDED","Worker de laboratorio cerrado.");
  if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");
 }
 function command(kind,request,token){
  guard(token);
  const account=kind==="accountStart"||kind==="accountStep",start=kind.endsWith("Start");
  const keys=account?["operationId"]:["scope","operationId","activationId"];
  if(start)keys.push("confirmation","backupOffered");
  if(!exact(request,keys))fail("INVALID","Solicitud de purga incompatible.");
  const cmd=structuredClone(request),scope=account?{scopeKind:"personal"}:cmd.scope;
  const path=workspaceDocumentPath(uid,scope,"wsPages",cmd.operationId).slice(0,-2);
  if(!account)workspaceDocumentPath(uid,scope,"wsPages",cmd.activationId);
  if(start&&(cmd.backupOffered!==true||cmd.confirmation!==(account?"ELIMINAR MI CUENTA DEFINITIVAMENTE":"ELIMINAR DEFINITIVAMENTE")))fail("INVALID","Confirmación explícita requerida.");
  return {cmd,scope,account,start,path:account?user:path,job:account?accountJob:workspaceLifecyclePath(uid,scope)};
 }
 async function execute(kind,request,token){
  const c=command(kind,request,token);
  if(active.has(lock))fail("CONFLICT","Otro paso de purga está activo en este laboratorio.");
  active.add(lock);busy=true;let staged=false;
  try{
   const result=await db.runTransaction(async tx=>{
    guard(token);
    const seen=new Map();
    async function get(p){
     const k=key(p);
     if(!seen.has(k))seen.set(k,await tx.get(ref(p)));
     return seen.get(k);
    }
    const value=async p=>{const s=await get(p);return s.exists?s.data():null;};
    const fence=await value(accountJob);
    const root=await value(c.path);
    const job=c.account?fence:await value(c.job);
    let plan;
    if(c.start){
     const account=c.account?root:await value(user);
     plan=c.account?planAccountPurgeStart({actor,request:c.cmd,now:2000,observation:{account,fence}}):
      planWorkspacePurgeStart({actor,request:c.cmd,now:2000,observation:{account,root,job,accountFence:fence}});
    }else{
     if(!job||job.operationId!==c.cmd.operationId||job.schemaVersion!==1||
        !(c.account?["purging","dataRemoved","completed"]:["purging","completed"]).includes(job.state)||
        !c.account&&job.activationId!==c.cmd.activationId)fail("CONFLICT","Trabajo de purga no verificable.");
     if(!c.account&&fence!==null)fail("NOT_FOUND","Cuenta bloqueada.");
     // All document existence reads participate in the native transaction;
     // metadata enumeration itself remains outside its snapshot.
     const scanner=createFencedDescendantScanner({port:{
      listCollections:async p=>(await ref(p).listCollections()).map(x=>x.path.split("/")),
      listDocuments:async p=>(await db.collection(p.join("/")).listDocuments()).map(x=>x.path.split("/")),
      exists:async p=>(await get(p)).exists
     }});
     const inventory=c.account?await scanner.account(uid):await scanner.scope(uid,c.scope);
     plan=c.account?planAccountPurgeStep({worker,request:{uid,operationId:c.cmd.operationId},observation:{account:root,fence,inventory,external:null}}):
      planWorkspacePurgeStep({actor,request:c.cmd,observation:{root,job,inventory,accountFence:fence}});
    }
    if(plan.authorized!==false||!Array.isArray(plan.writes)||plan.writes.length>51)fail("INVALID","Plan de purga incompatible.");
    // Recheck all delete targets before staging any write, including the
    // root in the separate empty-scan completion transaction.
    const unique=new Set();
    for(const w of plan.writes){
     const k=key(w.path);
     if(unique.has(k))fail("INVALID","Escritura duplicada.");
     unique.add(k);
     const s=seen.get(k);
     if(!s)fail("INVALID","Escritura sin lectura transaccional.");
     if(w.method==="delete"){
      if(c.start||k===key(c.job)||!s.exists||!s.updateTime||
        (await ref(w.path).listCollections()).length!==0)fail("CONFLICT","Hoja cambió durante la inspección.");
     }else if(w.method==="create"||w.method==="update"){
      if(k!==key(c.job)&&!(c.start&&!c.account&&k===key(c.path)))fail("INVALID","Ruta de control incompatible.");
      if((w.method==="create")===s.exists||!w.fields||!Array.isArray(w.serverTimestampFields))fail("CONFLICT","Registro de control cambió.");
     }else fail("INVALID","Método no permitido.");
    }
    guard(token);
    for(const w of plan.writes){
     staged=true;
     const r=ref(w.path),s=seen.get(key(w.path));
     if(w.method==="delete")tx.delete(r,{lastUpdateTime:s.updateTime});
     else{
      const fields={...w.fields};
      for(const k of w.serverTimestampFields)fields[k]=FieldValue.serverTimestamp();
      if(w.method==="create")tx.create(r,fields);
      else tx.update(r,fields,{lastUpdateTime:s.updateTime});
     }
    }
    return Object.freeze({synthetic:true,state:plan.state,writeCount:plan.writes.length,
     ...(Object.hasOwn(plan,"nextAction")?{nextAction:plan.nextAction}:{}),
     ...(Object.hasOwn(plan,"deletedCount")?{deletedCount:plan.deletedCount}:{})});
   },{maxAttempts:1});
   if(afterCommit&&result.writeCount)await afterCommit(result);
   guard(token);return result;
  }catch(error){
   if(staged)fail("ACK_UNKNOWN","Paso posiblemente confirmado; consulte el mismo trabajo.");
   throw error;
  }finally{busy=false;active.delete(lock);}
 }
 return Object.freeze({
  startAccount:(request,token)=>execute("accountStart",request,token),
  stepAccount:(request,token)=>execute("accountStep",request,token),
  startScope:(request,token)=>execute("scopeStart",request,token),
  stepScope:(request,token)=>execute("scopeStep",request,token),
  async close(){if(busy)fail("CONFLICT","Paso de purga en curso.");if(!closed){closed=true;await db.terminate();}}
 });
}
