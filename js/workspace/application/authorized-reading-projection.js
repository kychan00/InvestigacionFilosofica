import {validatePayload,validBlockId} from "../domain/block-schema.js";
import {readPersistedReading} from "./reading-persistence-contract.js";
import {readingProgress} from "./reading-plan.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

const MAX_RECORDS=2000,MAX_BYTES=8*1024*1024;
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const safeId=v=>validBlockId(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);
// Legacy notebook reads remain unchanged. Opt-in readings require matching
// marked project lifecycle at both boundaries, not a coherent DB snapshot.
export function checkReadingProjectBoundaries(before,after){
 function read(part){
  const root=part?.readingRoot;
  if(!plain(root)||Object.keys(root).length!==3||root.workspaceVersion!==1||
   !safeId(root.workspaceActivationId)||!["active","paused","archived"].includes(root.status))
   fail("READ_ONLY","Activación de lecturas no disponible.");
  return {activationId:root.workspaceActivationId,status:root.status};
 }
 const first=read(before),last=read(after);
 if(!equal(first,last))fail("CONFLICT","El ciclo de vida del proyecto cambió.");
 return Object.freeze(last);
}
// Internal builder only; caller must wrap methods in the existing session
// generation guard. A detached result is not proof of authority or a draft.
export function buildAuthorizedReadingProjection({projection,works,project}){
 const identity=projection.identity,scope=identity.scope;
 if(identity.synthetic!==false||identity.environment!=="emulator"||scope.scopeKind!=="project"||!Array.isArray(works)||works.length>MAX_RECORDS)
  fail("READ_ONLY","Proyección autorizada requerida.");
 const source=new Map(works.map(w=>[w?.id,w]));
 const rows=new Map(),issues=projection.issues().filter(i=>i.kind==="workProject").map(i=>Object.freeze({id:i.id,reason:i.reason}));
 let bytes=0;const encoder=new TextEncoder();
 for(const item of projection.entries("workRef")){
  const ref=item.payload.ref;if(ref.kind!=="workProject")continue;
  const work=projection.resolve(ref),raw=source.get(ref.id);
  if(!work||!raw)fail("INVALID","Asignación sin registro canónico.");
  let status,record=null;
  try{
   const parsed=readPersistedReading(Object.hasOwn(raw,"wsReading")?raw.wsReading:undefined);
   status=parsed.status;record=parsed.record;
  }catch{
   status="incompatible";issues.push(Object.freeze({id:ref.id,reason:"incompatibleReading"}));
  }
  const row=Object.freeze({ref:work.ref,title:work.title,projectStatus:project.status,activationId:project.activationId,
   status,record,progress:record?readingProgress(record.state):null,writable:false});
  bytes+=encoder.encode(JSON.stringify(row)).length;
  if(bytes>MAX_BYTES)fail("LIMIT","Proyección de lecturas fuera del presupuesto local.");
  rows.set(ref.id,row);
 }
 source.clear();
 function get(ref){
  let checked;try{checked=validatePayload("workRef",1,{ref},scope).ref;}catch{fail("INVALID","Referencia de lectura incompatible.");}
  if(checked.kind!=="workProject")fail("INVALID","Referencia de lectura incompatible.");
  const row=rows.get(checked.id);if(!row)fail("NOT_FOUND","Asignación no disponible.");
  return row;
 }
 return Object.freeze({get,list:()=>Object.freeze([...rows.values()]),issues:()=>Object.freeze(issues.slice())});
}
