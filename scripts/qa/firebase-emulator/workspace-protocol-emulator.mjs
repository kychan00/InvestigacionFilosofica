// Privileged local demo adapter. No production credentials, endpoint or UI mount.
import {Firestore,FieldValue,Timestamp} from "firebase-admin/firestore";
import {protocolPersistencePath,readPersistedProtocol,planPersistedProtocolRevision} from "../../../js/workspace/application/protocol-persistence.js";
import {accountFencePath} from "../../../js/workspace/application/workspace-account-fence.js";
import {workspaceLifecyclePath} from "../../../js/workspace/application/workspace-lifecycle-plan.js";
import {repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
const uid="alice",actor=Object.freeze({uid,emailVerified:true}),credential="verified-alice-fixture";
const exact=(o,k)=>o&&typeof o==="object"&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
function dto(data){
 const result={...data};
 for(const field of ["createdAt","updatedAt"])if(Object.hasOwn(result,field)){
  const t=result[field];result[field]=t instanceof Timestamp?{seconds:t.seconds,nanoseconds:t.nanoseconds}:null;
 }
 return result;
}
export function createProtocolPersistenceEmulator(projectId,{afterCommit=null}={}){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-protocol-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only dedicated loopback protocol fixture allowed");
 if(afterCommit!==null&&typeof afterCommit!=="function")throw Error("Invalid fixture hook");
 const db=new Firestore({projectId,host,ssl:false});
 let closed=false;
 function guard(token){
  if(closed)fail("SESSION_ENDED","Puerto de protocolo cerrado.");
  if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");
 }
 async function execute(kind,request,token){
  guard(token);
  if(!exact(request,kind==="read"?["scope","expectedActivationId"]:["scope","expectedActivationId","operationId","expectedRevision","state"]))fail("INVALID","Solicitud de protocolo incompatible.");
  const cmd=structuredClone(request),path=protocolPersistencePath(uid,cmd.scope,"head"),root=path.slice(0,-2);
  const ref=p=>db.doc(p.join("/")),data=s=>s.exists?s.data():null;
  let staged=false;
  try{
   const result=await db.runTransaction(async tx=>{
    guard(token);
    const accountFence=data(await tx.get(ref(accountFencePath(uid))));
    const scopeFence=data(await tx.get(ref(workspaceLifecyclePath(uid,cmd.scope))));
    if(accountFence!==null||scopeFence!==null)fail("NOT_FOUND","Ámbito bloqueado.");
    const account=data(await tx.get(ref(["users",uid]))),rootData=data(await tx.get(ref(root)));
    const records=await tx.get(db.collection(path.slice(0,-1).join("/")).limit(52));
    const observation={account,accountFence,scopeFence,root:rootData,complete:records.size<=51,records:records.docs.map(d=>({id:d.id,data:dto(d.data())}))};
    if(kind==="read")return readPersistedProtocol({actor,request:cmd,observation});
    const plan=planPersistedProtocolRevision({actor,request:cmd,observation});
    if(plan.authorized!==false||plan.protocol!=="protocol-revision-v1"||plan.writes.length>3)fail("INVALID","Plan de protocolo incompatible.");
    guard(token);
    for(const w of plan.writes){
     const expected=protocolPersistencePath(uid,cmd.scope,w.path.at(-1));
     if(JSON.stringify(w.path)!==JSON.stringify(expected))fail("INVALID","Ruta de protocolo incompatible.");
     const fields={...w.fields};
     for(const k of w.serverTimestampFields)fields[k]=FieldValue.serverTimestamp();
     staged=true;
     if(w.method==="create")tx.create(ref(w.path),fields);
     else if(w.method==="update"&&w.path.at(-1)==="head")tx.update(ref(w.path),fields);
     else fail("INVALID","Escritura de protocolo incompatible.");
    }
    const {writes,authorized,protocol,...summary}=plan;
    return Object.freeze({...summary,writeCount:writes.length});
   },{maxAttempts:3});
   if(kind==="revise"&&result.writeCount&&afterCommit)await afterCommit(result);
   guard(token);return result;
  }catch(error){if(staged)fail("ACK_UNKNOWN","Edición posiblemente confirmada; consulte y concilie la misma operación.");throw error;}
 }
 return Object.freeze({read:(r,t)=>execute("read",r,t),revise:(r,t)=>execute("revise",r,t),async close(){if(!closed){closed=true;await db.terminate();}}});
}
