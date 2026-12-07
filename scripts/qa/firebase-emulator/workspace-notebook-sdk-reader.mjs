// QA-only client SDK reader shared by the Node and browser emulator harnesses.
import {collection,doc,query,limit,getDocFromServer,getDocsFromServer,Timestamp} from "firebase/firestore";
import {readPersistedReading} from "../../../js/workspace/application/reading-persistence-contract.js";
import {assignedBibliographyIds,privateReadingBibliographyFields,reconcileReadingBibliographies} from "../../../js/workspace/application/reading-bibliography-core.js";
import {checkReadingProjectBoundaries} from "../../../js/workspace/application/authorized-reading-projection.js";
import {validateScope} from "../../../js/workspace/domain/block-schema.js";
import {noteScope} from "../../../js/research-notes-model.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "../../../js/workspace/application/workspace-repository-contract.js";
const allowedFields={
 library:["title","authors","year","sourceRecordId","recordSnapshot"],
 works:["title","authors","year","sourceRecordId","recordSnapshot"],
 notes:["schemaVersion","type","title","body","source","locator","edition","bibliography","revision"]
};
const registeredFields=["type","journal","doi","referenceUrl","volume","issueNumber","issue","pages","publisher","institution","thesisType","editionLabel","originalYear","translator"];
function record(snapshot,kind,includeReadings,includeReadingBibliography){
 const data=snapshot.data(),out={};
 for(const key of allowedFields[kind])if(Object.hasOwn(data,key))out[key]=data[key];
 if(kind==="works"&&includeReadingBibliography)for(const key of registeredFields)if(Object.hasOwn(data,key))out[key]=data[key];
 if(kind==="works"&&includeReadings&&Object.hasOwn(data,"wsReading")){
  // Strict transport conversion; unknown/malformed maps become a private-free
  // incompatible marker, never a fabricated empty enrollment.
  try{
   const raw=data.wsReading;
   if(!raw||!(raw.updatedAt instanceof Timestamp))throw Error("Invalid timestamp");
   out.wsReading=readPersistedReading({...raw,updatedAt:{seconds:raw.updatedAt.seconds,nanoseconds:raw.updatedAt.nanoseconds}}).record;
  }catch{out.wsReading=null;}
 }
 // A stored id is not authority for a reference.
 return {...out,id:snapshot.id};
}
const meta=s=>({fromCache:s.metadata.fromCache,hasPendingWrites:s.metadata.hasPendingWrites});
// Shared server-only reader; authorization and lifecycle remain in each QA driver.
export function createNotebookSdkReadBundle({db,uid,readContext,check}){
 return async function readBundle(request,{signal}={}){
   check(signal);
   const owner=validateScope(request?.scope);
   const project=owner.scopeKind==="project"?noteScope(uid,owner.projectId):null;
   const paths={library:["users",uid,"library"],project,works:project?[...project,"works"]:null,notes:project?[...project,"notes"]:null};
   if(request.uid!==uid||request.epoch!==readContext()?.epoch||request.limit!==2001||!equal(request.paths,paths))fail("CONFLICT","Solicitud fuera del ámbito de prueba.");
   const includeReadings=request.includeReadings===true;
   if(Object.hasOwn(request,"includeReadings")&&(!includeReadings||!project))fail("INVALID","Capacidad de lecturas incompatible.");
   const includeReadingBibliography=request.includeReadingBibliography===true;
   if(Object.hasOwn(request,"includeReadingBibliography")&&(!includeReadingBibliography||!includeReadings))fail("INVALID","Capacidad bibliográfica incompatible.");
   async function readProject(){
    check(signal);const s=await getDocFromServer(doc(db,...project));check(signal);
    const data=s.exists()?s.data():null;
    const p={id:s.id,exists:s.exists(),deleting:data?.deleting===true,purging:data?.purging===true||data?.status==="purging",...meta(s)};
    if(!p.exists||p.deleting||p.purging||p.fromCache||p.hasPendingWrites)fail("NOT_FOUND","Proyecto no disponible.");
    if(includeReadings){
     if(["deleting","purging"].some(k=>Object.hasOwn(data,k)&&typeof data[k]!=="boolean"))fail("INVALID","Ciclo de vida incompatible.");
     p.readingRoot={workspaceVersion:data.workspaceVersion??null,workspaceActivationId:data.workspaceActivationId??null,status:data.status??null};
    }
    return p;
   }
   async function readCollection(kind){
    check(signal);
    // No orderBy(updatedAt): older records without that field must not disappear.
    const s=await getDocsFromServer(query(collection(db,...paths[kind]),limit(2001)));
    check(signal);
    if(s.metadata.fromCache||s.metadata.hasPendingWrites)fail("OFFLINE","Lectura no confirmada.");
    if(s.size>2000)fail("LIMIT","Colección fuera del límite.");
    return {...meta(s),records:s.docs.map(d=>record(d,kind,includeReadings,includeReadingBibliography))};
   }
   async function readBibliographies(works){
    const ids=assignedBibliographyIds(works.records),observations=[];
    // At most eight point reads in flight. Stop scheduling on invalidation.
    for(let i=0;i<ids.length;i+=8){
     check(signal);
     const batch=await Promise.all(ids.slice(i,i+8).map(async id=>{
      check(signal);const s=await getDocFromServer(doc(db,"users",uid,"workBibliographies",id));check(signal);
      if(s.id!==id||s.metadata.fromCache||s.metadata.hasPendingWrites)fail("OFFLINE","Ficha no confirmada.");
      if(!s.exists())return {id,exists:false,record:null};
      let record;
      try{const raw=s.data();record={id,...privateReadingBibliographyFields({...raw,id})};}
      catch{record={id,incompatible:true};}
      return {id,exists:true,record};
     }));
     observations.push(...batch);
    }
    return {fromCache:false,hasPendingWrites:false,records:observations};
   }
   try{
    const projectBefore=project?await readProject():null;
    if(includeReadingBibliography)checkReadingProjectBoundaries(projectBefore,projectBefore);
    const [library,works,notes]=await Promise.all([readCollection("library"),project?readCollection("works"):null,project?readCollection("notes"):null]);
    let bibliographies,worksAfter;
    if(includeReadingBibliography){
     bibliographies=await readBibliographies(works);
     worksAfter=await readCollection("works");
     reconcileReadingBibliographies({works:works.records,worksAfter:worksAfter.records,observations:bibliographies.records});
    }
    const projectAfter=project?await readProject():null;
    check(signal);
    return {uid,epoch:readContext()?.epoch,projectId:owner.projectId??null,projectBefore,projectAfter,library,works,notes,...(includeReadings?{includeReadings:true}:{}),...(includeReadingBibliography?{includeReadingBibliography:true,bibliographies,worksAfter}:{})};
   }catch(error){
    check(signal);
    if(["permission-denied","unauthenticated"].includes(error?.code))fail("READ_ONLY","Lectura denegada por reglas.");
    if(["unavailable","deadline-exceeded"].includes(error?.code))fail("OFFLINE","Servidor no disponible.");
    throw error;
   }
 };
}
