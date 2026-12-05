// REAL Firestore transactions, isolated emulator ONLY. Synthetic identity
// fixture, not a remote authorization service. Never import in app runtime.
import {Firestore,FieldValue,Timestamp} from "firebase-admin/firestore";
import {createHash} from "node:crypto";
import {createSyntheticTrustedWorkspaceExecutor} from "../../../js/workspace/application/trusted-workspace-executor.js";
import {createFirestoreWorkspaceSession} from "../../../js/workspace/application/firestore-workspace-session.js";
const sha=v=>createHash("sha256").update(v).digest("hex");
const dto=v=>v instanceof Timestamp?{seconds:v.seconds,nanoseconds:v.nanoseconds}:Array.isArray(v)?v.map(dto):v&&typeof v==="object"?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,dto(x)])):v;
const json=v=>JSON.parse(JSON.stringify(v));
export function createTrustedEmulator(projectId){
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 if(!/^demo-workspace-[a-z0-9-]+$/.test(projectId)||! /^(127\.0\.0\.1|localhost):\d+$/.test(host))throw Error("Only loopback demo Firestore allowed");
 const db=new Firestore({projectId,host,ssl:false});
 const runTransaction=cb=>db.runTransaction(async native=>{
   let sealed=false;
   const check=()=>{if(sealed)throw Error("Read after staging");};
   return cb({
    get:async path=>{check();const s=await native.get(db.doc(path.join("/")));return s.exists?dto(s.data()):null;},
    list:async(path,{limit,pageId})=>{check();let q=db.collection(path.join("/"));if(pageId!==undefined)q=q.where("pageId","==",pageId);const s=await native.get(q.limit(limit));return {complete:s.size<limit,records:s.docs.map(d=>({id:d.id,data:dto(d.data())}))};},
    stageWrites:async writes=>{check();sealed=true;for(const w of writes){const ref=db.doc(w.path.join("/")),fields=json(w.fields);for(const k of w.serverTimestampFields)fields[k]=FieldValue.serverTimestamp();if(w.method==="create")native.create(ref,fields);else if(w.method==="update")native.update(ref,fields);else throw Error("Unsupported write");}}
   });
  },{maxAttempts:3});
 const executor=createSyntheticTrustedWorkspaceExecutor({synthetic:true,
  authorize:async token=>({uid:"alice",emailVerified:token==="verified-alice-fixture",allowed:token==="verified-alice-fixture"}),
  receiptDigest:async value=>sha(value),
  allocateCheckpointId:({operationId,blockId})=>"h-"+sha(JSON.stringify([operationId,blockId])),
  runTransaction
 });
 function connect(scope,token){
  if(token!=="verified-alice-fixture")throw Error("Verified fixture required");
  return createFirestoreWorkspaceSession({emulatorOnly:true,actor:{uid:"alice",emailVerified:true},scope,
   readTransaction:runTransaction,execute:(kind,scope,operation)=>executor.execute({kind,scope,operation},token)});
 }
 return Object.freeze({connect,execute:(kind,scope,operation,token="verified-alice-fixture")=>executor.execute({kind,scope,operation},token),reconcile:(kind,scope,operation)=>executor.reconcile({kind,scope,operation},"verified-alice-fixture"),close:()=>db.terminate()});
}
