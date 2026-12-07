// QA only: real client SDK reads against a loopback Firestore emulator.
// Rules Unit Testing supplies mock auth claims, NOT real Firebase Auth tokens.
// No admin client for reads, no production configuration, no write API.
import {initializeTestEnvironment} from "@firebase/rules-unit-testing";
import {collection,doc,query,limit,getDocFromServer,getDocsFromServer} from "firebase/firestore";
import {readFile} from "node:fs/promises";
import {randomUUID} from "node:crypto";
import {validateScope} from "../../../js/workspace/domain/block-schema.js";
import {noteDocumentId,noteScope} from "../../../js/research-notes-model.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
const allowedFields={
 library:["title","authors","year","sourceRecordId","recordSnapshot"],
 works:["title","authors","year","sourceRecordId","recordSnapshot"],
 notes:["schemaVersion","type","title","body","source","locator","edition","bibliography","revision"]
};
function record(snapshot,kind){
 const data=snapshot.data(),out={};
 for(const key of allowedFields[kind])if(Object.hasOwn(data,key))out[key]=data[key];
 // A stored id is not authority for a reference.
 return {...out,id:snapshot.id};
}
const meta=s=>({fromCache:s.metadata.fromCache,hasPendingWrites:s.metadata.hasPendingWrites});
export async function openNotebookEmulatorHarness(projectId){
 const address=/^(127\.0\.0\.1|localhost):(\d+)$/.exec(process.env.FIRESTORE_EMULATOR_HOST||"");
 if(!/^demo-workspace-[a-z0-9-]+$/.test(projectId)||!address||+address[2]<1||+address[2]>65535)throw new Error("Only loopback demo Firestore allowed");
 const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
 const env=await initializeTestEnvironment({projectId,firestore:{host:address[1],port:+address[2],rules}});
 const drivers=new Set();let closed=false;
 function connect({uid,emailVerified}){
  if(closed)throw new Error("Harness closed");
  noteDocumentId(uid);if(typeof emailVerified!=="boolean")throw new TypeError("Fixture verification required");
  // Bound once to this mock identity. No privilege elevation on request.
  const db=env.authenticatedContext(uid,{email_verified:emailVerified}).firestore();
  let context=Object.freeze({uid,emailVerified,epoch:randomUUID()}),ended=false;
  const listeners=new Set();
  function revoke(){
   if(ended)return;
   ended=true;context=null;drivers.delete(driver);
   for(const cb of [...listeners]){try{cb();}catch{/* revoke all consumers */}}
   listeners.clear();
  }
  function check(signal){
   if(ended||signal?.aborted)fail("SESSION_ENDED","Sesión de prueba terminada.");
   if(emailVerified!==true)fail("READ_ONLY","Propietario no verificado.");
  }
  const readBundle=createNotebookSdkReadBundle({db,uid,readContext:()=>context,check});
  const driver=Object.freeze({environment:"emulator",readContext:()=>context,readBundle,
   subscribeOwnerChange(cb){if(ended||typeof cb!=="function")throw new Error("Inactive fixture");listeners.add(cb);return()=>listeners.delete(cb);},revoke});
  drivers.add(driver);return driver;
 }
 return Object.freeze({env,connect,async close(){if(closed)return;closed=true;for(const driver of [...drivers])driver.revoke();await env.cleanup();}});
}

// Shared server-only reader; authorization and lifecycle remain in each QA driver.
export function createNotebookSdkReadBundle({db,uid,readContext,check}){
 return async function readBundle(request,{signal}={}){
   check(signal);
   const owner=validateScope(request?.scope);
   const project=owner.scopeKind==="project"?noteScope(uid,owner.projectId):null;
   const paths={library:["users",uid,"library"],project,works:project?[...project,"works"]:null,notes:project?[...project,"notes"]:null};
   if(request.uid!==uid||request.epoch!==readContext()?.epoch||request.limit!==2001||!equal(request.paths,paths))fail("CONFLICT","Solicitud fuera del ámbito de prueba.");
   async function readProject(){
    check(signal);const s=await getDocFromServer(doc(db,...project));check(signal);
    const data=s.exists()?s.data():null;
    const p={id:s.id,exists:s.exists(),deleting:data?.deleting===true,purging:data?.purging===true||data?.status==="purging",...meta(s)};
    if(!p.exists||p.deleting||p.purging||p.fromCache||p.hasPendingWrites)fail("NOT_FOUND","Proyecto no disponible.");
    return p;
   }
   async function readCollection(kind){
    check(signal);
    // No orderBy(updatedAt): older records without that field must not disappear.
    const s=await getDocsFromServer(query(collection(db,...paths[kind]),limit(2001)));
    check(signal);
    if(s.metadata.fromCache||s.metadata.hasPendingWrites)fail("OFFLINE","Lectura no confirmada.");
    if(s.size>2000)fail("LIMIT","Colección fuera del límite.");
    return {...meta(s),records:s.docs.map(d=>record(d,kind))};
   }
   try{
    const projectBefore=project?await readProject():null;
    const [library,works,notes]=await Promise.all([readCollection("library"),project?readCollection("works"):null,project?readCollection("notes"):null]);
    const projectAfter=project?await readProject():null;
    check(signal);
    return {uid,epoch:readContext()?.epoch,projectId:owner.projectId??null,projectBefore,projectAfter,library,works,notes};
   }catch(error){
    check(signal);
    if(["permission-denied","unauthenticated"].includes(error?.code))fail("READ_ONLY","Lectura denegada por reglas.");
    if(["unavailable","deadline-exceeded"].includes(error?.code))fail("OFFLINE","Servidor no disponible.");
    throw error;
   }
 };
}
