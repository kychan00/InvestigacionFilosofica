// Isolated Admin SDK transaction adapter for the local demo emulator only.
// Fixture credentials are NOT Firebase Auth, IAM or production authority.
import {Firestore,FieldValue,Timestamp} from "firebase-admin/firestore";
import {randomBytes} from "node:crypto";
import {readingCommandPaths,planTrustedReadingEnrollment,planTrustedReadingDetach,planTrustedReadingUpdate,inspectTrustedReading} from "../../../js/workspace/application/reading-enrollment-plan.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "../../../js/workspace/application/workspace-repository-contract.js";

const actor=Object.freeze({uid:"alice",emailVerified:true,allowed:true,revocationChecked:true});
const credential="verified-alice-fixture";
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
function assignmentDto(data){
 const raw=data.wsReading;
 if(!plain(raw))return data;
 // Only convert the actual SDK Timestamp, without recursively transforming
 // unrelated academic data or coercing malformed timestamp maps.
 const updatedAt=raw.updatedAt;
 return {...data,wsReading:{...raw,updatedAt:updatedAt instanceof Timestamp
  ?{seconds:updatedAt.seconds,nanoseconds:updatedAt.nanoseconds}:null}};
}
export function createReadingTrustedEmulator(projectId,{afterCommit=null}={}){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-[a-z0-9-]+$/.test(projectId)||!/^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only loopback demo Firestore allowed");
 if(afterCommit!==null&&typeof afterCommit!=="function")throw Error("Invalid fixture hook");
 const db=new Firestore({projectId,host,ssl:false});
 let closed=false;
 function guard(token){
  if(closed)fail("SESSION_ENDED","Puerto de laboratorio cerrado.");
  if(token!==credential)fail("UNAUTHENTICATED","Credencial de fixture no autorizada.");
 }
 function command(kind,request,token){
  guard(token);
  readingCommandPaths({actor,request,kind});
  // Copy validated request synchronously before any await, including nested refs.
  const cmd=structuredClone(request);
  const paths=readingCommandPaths({actor,request:cmd,kind});
  return {cmd,paths};
 }
 async function observe(tx,paths){
  const keys=Object.keys(paths),snapshots=await tx.getAll(...keys.map(k=>db.doc(paths[k].join("/"))));
  // Match by reference path, fail closed if any observation is absent or duplicated.
  const indexed=new Map(snapshots.map(s=>[s.ref.path,s]));
  if(snapshots.length!==keys.length||indexed.size!==keys.length)fail("INVALID","Observación transaccional incompleta.");
  return Object.fromEntries(keys.map(k=>{
   const s=indexed.get(paths[k].join("/"));
   if(!s)fail("INVALID","Observación transaccional incompatible.");
   const data=s.exists?s.data():null;
   return [k,k==="assignment"&&data!==null?assignmentDto(data):data];
  }));
 }
 async function inspect(request,token){
  const {cmd,paths}=command("inspect",request,token);
  const result=await db.runTransaction(async tx=>{
   guard(token);
   const observation=await observe(tx,paths);
   guard(token);
   return inspectTrustedReading({actor,request:cmd,observation});
  },{maxAttempts:3}); // read-write transaction, no staged writes: require current observations
  guard(token);
  return result;
 }
 async function execute(kind,request,token){
  if(!["enroll","detach","update"].includes(kind))fail("INVALID","Comando de lectura desconocido.");
  const {cmd,paths}=command(kind,request,token);
  // One candidate per invocation, outside retryable transaction callback.
  const candidateEpoch=kind==="enroll"?randomBytes(24).toString("hex"):null;
  let stagedEver=false;
  try{
   const result=await db.runTransaction(async tx=>{
    guard(token);
    const observation=await observe(tx,paths);
    guard(token);
    const plan=kind==="enroll"?planTrustedReadingEnrollment({actor,request:cmd,observation,candidateEpoch}):kind==="update"?planTrustedReadingUpdate({actor,request:cmd,observation}):planTrustedReadingDetach({actor,request:cmd,observation});
    const protocol={enroll:"reading-enrollment-v1",update:"reading-update-v1",detach:"reading-detach-v1"}[kind];
    if(plan.authorized!==false||plan.requiresSingleTransaction!==true||plan.requiresFreshRead!==true||plan.protocol!==protocol||!Array.isArray(plan.writes)||plan.writes.length>(kind==="detach"?2:1))fail("INVALID","Plan de lectura incompatible.");
    if(plan.writes.length===0){
     if(kind==="detach")fail("INVALID","Retirada sin escritura.");
     return Object.freeze({status:kind==="enroll"?"alreadyEnrolled":"unchanged",requiresFreshRead:true});
    }
    const w=plan.writes[0];
    if(!equal(w.path,paths.assignment))fail("INVALID","Ruta de escritura incompatible.");
    const ref=db.doc(paths.assignment.join("/"));
    if(kind==="enroll"||kind==="update"){
     if(plan.writes.length!==1||w.method!=="update"||!equal(Object.keys(w.fields),["wsReading"])||
      !equal(w.serverTimestampPaths,[["wsReading","updatedAt"]])||!plain(w.fields.wsReading)||
      !equal(Object.keys(w.fields.wsReading).sort(),["assignmentEpoch","revision","schemaVersion","state"]))fail("INVALID","Escritura de seguimiento incompatible.");
     const fields=w.fields.wsReading;
     if(fields.schemaVersion!==1||fields.assignmentEpoch!==(kind==="enroll"?candidateEpoch:cmd.expectedEpoch)||
      fields.revision!==(kind==="enroll"?1:cmd.expectedRevision+1)||
      kind==="update"&&!equal(fields.state,cmd.state))fail("INVALID","Identidad o estado de escritura incompatible.");
     const value={...w.fields.wsReading,updatedAt:FieldValue.serverTimestamp()};
     // A single update of the map, never set/merge the entire document.
     tx.update(ref,{wsReading:value});
    }else{
     const touch=plan.writes[1];
     if(plan.writes.length!==2||w.method!=="delete"||!equal(Object.keys(w).sort(),["method","path"])||
      !touch||!equal(Object.keys(touch).sort(),["fields","method","path","serverTimestampFields"])||
      touch.method!=="update"||!equal(touch.path,paths.project)||!equal(touch.fields,{})||
      !equal(touch.serverTimestampFields,["updatedAt"]))fail("INVALID","Retirada incompatible.");
     tx.delete(ref);
     tx.update(db.doc(paths.project.join("/")),{updatedAt:FieldValue.serverTimestamp()});
    }
    stagedEver=true;
    return Object.freeze({status:kind==="enroll"?"enrolled":kind==="update"?"updated":"detached",requiresFreshRead:true});
   },{maxAttempts:3});
   // Fault injection only after native transaction returns successfully.
   if(afterCommit&&["enrolled","updated","detached"].includes(result.status))await afterCommit(result);
   guard(token);
   return result;
  }catch(error){
   // A staged attempt may have committed. Conservatively classify even a
   // later retry failure as ambiguous; never auto-resubmit after this.
   if(stagedEver)fail("ACK_UNKNOWN","Resultado de escritura no confirmado; consulte el estado actual.");
   throw error;
  }
 }
 return Object.freeze({
  enroll:(request,token)=>execute("enroll",request,token),
  detach:(request,token)=>execute("detach",request,token),
  update:(request,token)=>execute("update",request,token),
  inspect,
  async close(){if(!closed){closed=true;await db.terminate();}}
 });
}
