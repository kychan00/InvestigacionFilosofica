import {validBlockId,validateScope,validatePayload} from "../domain/block-schema.js";
import {validateReadingState} from "./reading-plan.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

// Pure candidate contract. The timestamp is supplied by a trusted commit
// boundary, never part of the client's operation. No Firestore SDK here.
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const shape=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const revision=v=>Number.isSafeInteger(v)&&v>=1;
const epoch=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{16,128}$/.test(v);
const empty=Object.freeze({role:null,status:null,currentPage:null,totalPages:null});
function invalid(){fail("INVALID","Contrato de seguimiento incompatible.");}
function timestamp(value){
 if(!shape(value,["seconds","nanoseconds"])||!Number.isSafeInteger(value.seconds)||value.seconds< -62135596800||
  value.seconds>253402300799||!Number.isInteger(value.nanoseconds)||value.nanoseconds<0||value.nanoseconds>=1000000000)invalid();
 return Object.freeze({seconds:value.seconds,nanoseconds:value.nanoseconds});
}
export function readPersistedReading(raw){
 // Only an absent field is legacy. Explicit null and future versions must
 // not be interpreted as blank state and overwritten.
 if(raw===undefined)return Object.freeze({status:"unenrolled",record:null});
 try{
  if(!shape(raw,["schemaVersion","assignmentEpoch","revision","state","updatedAt"])||raw.schemaVersion!==1||
   !epoch(raw.assignmentEpoch)||!revision(raw.revision))invalid();
  const record=Object.freeze({schemaVersion:1,assignmentEpoch:raw.assignmentEpoch,revision:raw.revision,state:validateReadingState(raw.state),updatedAt:timestamp(raw.updatedAt)});
  return Object.freeze({status:"ready",record});
 }catch{fail("READ_ONLY","Seguimiento persistido incompatible; no se sobrescribirá.");}
}
export function validateReadingWrite(operation,scope){
 if(!shape(operation,["ref","expectedEpoch","expectedRevision","state"])||!epoch(operation.expectedEpoch)||!revision(operation.expectedRevision))invalid();
 let ref;
 try{ref=validatePayload("workRef",1,{ref:operation.ref},scope).ref;}catch{invalid();}
 if(ref.kind!=="workProject")fail("READ_ONLY","La operación requiere una asignación del proyecto.");
 return Object.freeze({ref,expectedEpoch:operation.expectedEpoch,expectedRevision:operation.expectedRevision,state:validateReadingState(operation.state)});
}
// Shared fields before the actual server commit timestamp exists.
export function readingEnrollmentFields(assignmentEpoch){
 if(!epoch(assignmentEpoch))invalid();
 return Object.freeze({schemaVersion:1,assignmentEpoch,revision:1,state:empty});
}
// Enrollment deliberately has NO draft/state/expectedRevision. A legacy
// assignment must be enrolled, read again, and explicitly edited afterward.
export function planReadingEnrollment(raw,assignmentEpoch,committedAt){
 const current=readPersistedReading(raw);
 if(current.status==="ready")return Object.freeze({changed:false,record:current.record});
 return Object.freeze({changed:true,record:Object.freeze({...readingEnrollmentFields(assignmentEpoch),updatedAt:timestamp(committedAt)})});
}
export function planReadingWrite(raw,operation,scope,committedAt){
 const op=validateReadingWrite(operation,scope),current=readPersistedReading(raw);
 if(current.status!=="ready")fail("CONFLICT","Inicialice y vuelva a consultar la asignación.");
 const prior=current.record;
 if(prior.assignmentEpoch!==op.expectedEpoch||prior.revision!==op.expectedRevision)fail("CONFLICT","La identidad o revisión de la lectura cambió.");
 if(equal(prior.state,op.state))return Object.freeze({changed:false,record:prior});
 if(prior.revision===Number.MAX_SAFE_INTEGER)fail("LIMIT","Revisión de lectura agotada.");
 return Object.freeze({changed:true,record:Object.freeze({...prior,revision:prior.revision+1,state:op.state,updatedAt:timestamp(committedAt)})});
}

// In-memory synchronous simulation ONLY. Fixture controls do not authenticate
// callers and cannot confer authority in production. No storage or timers.
export function createReadingPersistenceSimulation({uid,scope,assignmentIds=[],now}){
 let owner;
 try{owner=Object.freeze({...validateScope(scope)});}catch{invalid();}
 if(owner.scopeKind!=="project"||!validBlockId(uid)||!Array.isArray(assignmentIds)||assignmentIds.length>2000||
  typeof now!=="function"||assignmentIds.some(id=>!validBlockId(id))||new Set(assignmentIds).size!==assignmentIds.length)invalid();
 const records=new Map(assignmentIds.map(id=>[id,undefined]));
 let project="active",sequence=0,closed=false,lifecycleGeneration=0;
 const leases=new Set();
 function live(){if(closed)fail("SESSION_ENDED","Simulación cerrada.");}
 function checkedRef(ref){
  let checked;try{checked=validatePayload("workRef",1,{ref},owner).ref;}catch{invalid();}
  if(checked.kind!=="workProject")fail("READ_ONLY","Asignación requerida.");
  return checked;
 }
 function assignment(ref,write){
  live();const checked=checkedRef(ref);
  if(["missing","deleting","purging"].includes(project)||!records.has(checked.id))fail("NOT_FOUND","Proyecto o asignación no disponible.");
  if(write&&project!=="active")fail("READ_ONLY","Proyecto no editable.");
  return checked.id;
 }
 function open(context){
  live();
  if(context?.uid!==uid||context.emailVerified!==true)fail("READ_ONLY","Propietario verificado requerido en simulación.");
  let ended=false;
  const lease={end(){ended=true;leases.delete(lease);}};
  leases.add(lease);
  function guard(){live();if(ended)fail("SESSION_ENDED","Lease simulado terminado.");}
  return Object.freeze({
   read(ref){guard();return readPersistedReading(records.get(assignment(ref,false)));},
   enroll(ref){
    guard();const id=assignment(ref,true),prior=readPersistedReading(records.get(id));
    if(prior.status==="ready")return Object.freeze({changed:false,record:prior.record});
    const generation=lifecycleGeneration,time=now();guard();assignment(ref,true);
    // A fixture clock is expected pure; detect any synchronous reentrancy
    // that changes the current assignment before committing.
    if(generation!==lifecycleGeneration||records.get(id)!==undefined)fail("CONFLICT","La asignación cambió.");
    if(sequence===Number.MAX_SAFE_INTEGER)fail("LIMIT","Identidad simulada agotada.");
    const result=planReadingEnrollment(undefined,"simulated-epoch-"+String(++sequence).padStart(12,"0"),time);
    records.set(id,result.record);return result;
   },
   update(operation){
    guard();const op=validateReadingWrite(operation,owner),id=assignment(op.ref,true);
    const prior=records.get(id),checked=readPersistedReading(prior);
    if(checked.status!=="ready"||checked.record.assignmentEpoch!==op.expectedEpoch||checked.record.revision!==op.expectedRevision)fail("CONFLICT","La lectura cambió.");
    if(equal(checked.record.state,op.state))return Object.freeze({changed:false,record:checked.record});
    const generation=lifecycleGeneration,time=now();guard();assignment(op.ref,true);
    if(generation!==lifecycleGeneration||records.get(id)!==prior)fail("CONFLICT","La lectura cambió.");
    const result=planReadingWrite(prior,op,owner,time);records.set(id,result.record);return result;
   },
   close:lease.end
  });
 }
 // Fixture operations simulate canonical assignment lifecycle, not a public
 // remote write port. Epochs are allocated once within this simulation.
 return Object.freeze({open,
  attach(id){live();if(!validBlockId(id))invalid();if(project!=="active")fail("READ_ONLY","Proyecto no editable.");if(!records.has(id)){if(records.size>=2000)fail("LIMIT","Colección simulada llena.");records.set(id,undefined);lifecycleGeneration++;}},
  detach(id){live();if(!validBlockId(id))invalid();if(project!=="active")fail("READ_ONLY","Proyecto no editable.");if(records.delete(id))lifecycleGeneration++;},
  setProjectState(next){live();if(!["active","paused","archived","deleting","purging","missing"].includes(next))invalid();if(project!==next){project=next;lifecycleGeneration++;}if(next==="missing")records.clear();},
  revokeAll(){for(const lease of [...leases])lease.end();},
  close(){closed=true;for(const lease of [...leases])lease.end();records.clear();}
 });
}
