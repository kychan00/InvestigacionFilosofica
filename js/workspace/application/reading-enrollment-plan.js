import {validateScope,validatePayload,validBlockId} from "../domain/block-schema.js";
import {workspaceDocumentPath,decodeWorkspaceRoot} from "./firestore-record-codec.js";
import {assertAccountUnfenced} from "./workspace-account-fence.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
import {readPersistedReading,readingEnrollmentFields,validateReadingWrite,planReadingWrite} from "./reading-persistence-contract.js";

// Pure trusted-boundary proposal. No SDK, authentication, write, entropy
// generation or privileged endpoint. Observations must come from one
// trusted transaction, never from the caller or its cache.
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const safeId=v=>validBlockId(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);
const freeze=v=>{if(v&&typeof v==="object"&&!Object.isFrozen(v)){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
function invalid(){fail("INVALID","Solicitud de inscripción incompatible.");}
function target(actor,request,extraKeys=[]){
 if(!actor||actor.emailVerified!==true||actor.allowed!==true||actor.revocationChecked!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
 if(!exact(request,["scope","ref","expectedActivationId",...extraKeys])||!safeId(request.expectedActivationId))invalid();
 let ref,rootPath;
 try{
  validateScope(request.scope);
  if(request.scope.scopeKind!=="project")invalid();
  ref=validatePayload("workRef",1,{ref:request.ref},request.scope).ref;
  if(ref.kind!=="workProject"||!safeId(ref.id))invalid();
  rootPath=workspaceDocumentPath(actor.uid,request.scope,"wsPages",ref.id).slice(0,-2);
 }catch{invalid();}
 return {rootPath,ref};
}
// Derive all five document paths from a validated command and fixture actor.
// No caller-supplied physical paths or UID.
export function readingCommandPaths({actor,request,kind}){
 if(!["enroll","detach","inspect","update"].includes(kind))invalid();
 const {rootPath,ref}=target(actor,request,kind==="update"?["expectedEpoch","expectedRevision","state"]:kind==="detach"?["expectedEpoch","expectedRevision"]:[]);
 if(kind==="update")validateReadingWrite({ref,expectedEpoch:request.expectedEpoch,expectedRevision:request.expectedRevision,state:request.state},request.scope);
 return freeze({account:["users",actor.uid],accountFence:["workspaceAccountLifecycle",actor.uid],
  project:rootPath,projectFence:["users",actor.uid,"workspaceLifecycle","project-"+request.scope.projectId],
  assignment:[...rootPath,"works",ref.id]});
}
function context(actor,request,observation,extraKeys=[],allowMissing=false){
 const {rootPath,ref}=target(actor,request,extraKeys);
 if(!exact(observation,["account","accountFence","project","projectFence","assignment"]))invalid();
 assertAccountUnfenced(observation.accountFence);
 if(observation.projectFence!==null)fail("NOT_FOUND","Proyecto no disponible durante eliminación.");
 const account=observation.account,project=observation.project;
 if(!plain(account)||account.deleting===true||account.purging===true||
  ["deleting","purging"].includes(account.status)||
  ["deleting","purging"].some(k=>Object.hasOwn(account,k)&&typeof account[k]!=="boolean"))fail("NOT_FOUND","Cuenta no disponible.");
 if(!plain(project)||project.deleting===true||project.purging===true||["deleting","purging"].includes(project.status)||
  ["deleting","purging"].some(k=>Object.hasOwn(project,k)&&typeof project[k]!=="boolean"))fail("NOT_FOUND","Proyecto no disponible.");
 const root=decodeWorkspaceRoot(request.scope,project);
 if(!safeId(project.workspaceActivationId)||project.workspaceActivationId!==request.expectedActivationId)fail("CONFLICT","La activación del proyecto cambió.");
 if(allowMissing&&observation.assignment===null)return {root,path:[...rootPath,"works",ref.id],record:Object.freeze({status:"missing",record:null})};
 if(!plain(observation.assignment))fail("NOT_FOUND","Asignación no disponible.");
 // Path is derived from authenticated UID + typed target, never request path.
 return {root,path:[...rootPath,"works",ref.id],record:readPersistedReading(observation.assignment.wsReading)};
}
export function planTrustedReadingEnrollment({actor,request,observation,candidateEpoch}){
 const {root,path,record}=context(actor,request,observation);
 if(!root.writable)fail("READ_ONLY","Proyecto no editable.");
 // A repeat only observes an existing map; it must not reset it.
 if(record.status==="ready")return freeze({protocol:"reading-enrollment-v1",authorized:false,requiresSingleTransaction:true,requiresFreshRead:true,writes:[]});
 const fields=readingEnrollmentFields(candidateEpoch);
 // Nested server timestamp path; not compatible with generic top-level
 // timestamp adapter. Future adapter must use a dedicated field-path write.
 return freeze({protocol:"reading-enrollment-v1",authorized:false,requiresSingleTransaction:true,requiresFreshRead:true,
  writes:[{method:"update",path,fields:{wsReading:fields},serverTimestampPaths:[["wsReading","updatedAt"]]}]});
}
// Guarded detach candidate for enrolled compatible assignments. Legacy
// uninitialized/incompatible records need a separate reviewed path. No
// delete is authorized merely by producing this descriptor.
export function planTrustedReadingDetach({actor,request,observation}){
 const {path,record}=context(actor,request,observation,["expectedEpoch","expectedRevision"]);
 if(typeof request.expectedEpoch!=="string"||!Number.isSafeInteger(request.expectedRevision)||request.expectedRevision<1)invalid();
 if(record.status!=="ready"||record.record.assignmentEpoch!==request.expectedEpoch||record.record.revision!==request.expectedRevision)fail("CONFLICT","La asignación o el seguimiento cambiaron.");
 // Preserve the legacy project ordering timestamp atomically with removal.
 return freeze({protocol:"reading-detach-v1",authorized:false,requiresSingleTransaction:true,requiresFreshRead:true,
  writes:[{method:"delete",path},{method:"update",path:path.slice(0,-2),fields:{},serverTimestampFields:["updatedAt"]}]});
}

// Inspection is a current observation, not a receipt of any earlier mutation.
export function inspectTrustedReading({actor,request,observation}){
 const {root,record}=context(actor,request,observation,[],true);
 return freeze({status:record.status,record:record.record,writable:root.writable&&record.status==="ready",canEnroll:root.writable&&record.status==="unenrolled",historicalOutcome:"notEstablished"});
}

// Trusted transaction candidate for an explicit, already-enrolled edit.
// The prior timestamp is passed only to the existing pure CAS planner as a
// valid placeholder. It is removed from the write descriptor; the actual
// timestamp MUST be supplied by the server in the same transaction.
export function planTrustedReadingUpdate({actor,request,observation}){
 const {root,path,record}=context(actor,request,observation,["expectedEpoch","expectedRevision","state"]);
 const op=validateReadingWrite({ref:request.ref,expectedEpoch:request.expectedEpoch,expectedRevision:request.expectedRevision,state:request.state},request.scope);
 if(!root.writable)fail("READ_ONLY","Proyecto no editable.");
 if(record.status!=="ready")fail("CONFLICT","Inicialice y vuelva a consultar la asignación.");
 const prior=record.record;
 const result=planReadingWrite(prior,op,request.scope,prior.updatedAt);
 const envelope={protocol:"reading-update-v1",authorized:false,requiresSingleTransaction:true,requiresFreshRead:true};
 if(!result.changed)return freeze({...envelope,writes:[]});
 const {updatedAt,...fields}=result.record;
 return freeze({...envelope,writes:[{method:"update",path,fields:{wsReading:fields},serverTimestampPaths:[["wsReading","updatedAt"]]}]});
}
