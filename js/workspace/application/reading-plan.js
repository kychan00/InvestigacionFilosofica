import {validateScope,validatePayload} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";

// 06A: local-only reading metadata, never a writer of existing works.
// A fixed synthetic notebook projection supplies canonical work identities.
// No Firebase, authorized-session adaptation, edition mutation or storage.
export const READING_ROLES=Object.freeze(["primary","secondary"]);
export const READING_STATUSES=Object.freeze(["toRead","reading","studied"]);
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const shape=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const page=v=>v===null||Number.isSafeInteger(v)&&v>=1;
const empty=Object.freeze({role:null,status:null,currentPage:null,totalPages:null});
export function validateReadingState(value){
 if(!shape(value,["role","status","currentPage","totalPages"])||
   !(value.role===null||READING_ROLES.includes(value.role))||
   !(value.status===null||READING_STATUSES.includes(value.status))||
   !page(value.currentPage)||!page(value.totalPages)||
   value.currentPage!==null&&value.totalPages!==null&&value.currentPage>value.totalPages)
  fail("INVALID","Estado de lectura incompatible.");
 return Object.freeze({role:value.role,status:value.status,currentPage:value.currentPage,totalPages:value.totalPages});
}
export function readingProgress(state){
 const {currentPage,totalPages}=validateReadingState(state);
 // The user declares both numbers; neither status nor citation locator
 // is evidence of completed pages or of a known edition length.
 return Object.freeze({currentPage,totalPages,percent:currentPage!==null&&totalPages!==null?100*(currentPage/totalPages):null});
}
export function createSyntheticReadingPlan({uid,scope,projection,restoreRows=null}){
 const owner=Object.freeze({...validateScope(scope)});
 if(owner.scopeKind!=="project"||typeof uid!=="string"||!uid||
  !equal(projection?.identity,{uid,scope:owner,synthetic:true})||
  typeof projection.resolve!=="function"||typeof projection.entries!=="function")
  fail("READ_ONLY","Se requiere un proyecto sintético de lectura.");
 const identity=Object.freeze({uid,scope:owner,synthetic:true});
 const states=new Map();
 let closed=false;
 function guard(){if(closed)fail("SESSION_ENDED","Plan de lectura cerrado.");}
 function work(ref){
  guard();
  let checked;
  try{checked=validatePayload("workRef",1,{ref},owner).ref;}
  catch{fail("INVALID","Referencia de lectura incompatible.");}
  if(checked.kind!=="workProject")fail("READ_ONLY","Clasifique la asignación del proyecto, no la biblioteca.");
  const record=projection.resolve(checked);
  if(!record)fail("NOT_FOUND","Lectura del proyecto no disponible.");
  return record;
 }
 function get(ref){
  const record=work(ref),entry=states.get(record.id)??{revision:0,state:empty};
  return Object.freeze({ref:record.ref,title:record.title,revision:entry.revision,state:entry.state,progress:readingProgress(entry.state)});
 }
 function list(){
  guard();
  return Object.freeze(projection.entries("workRef").filter(e=>e.payload.ref.kind==="workProject").map(e=>get(e.payload.ref)));
 }
 function update(ref,operation){
  const prior=get(ref);
  if(!shape(operation,["expectedRevision","state"]))fail("INVALID","Operación de seguimiento incompatible.");
  const {expectedRevision,state}=operation;
  if(!Number.isSafeInteger(expectedRevision)||expectedRevision<0)fail("INVALID","Revisión local inválida.");
  if(expectedRevision!==prior.revision)fail("CONFLICT","La lectura cambió; revise el estado actual.");
  const next=validateReadingState(state);
  if(equal(prior.state,next))return prior;
  if(prior.revision===Number.MAX_SAFE_INTEGER)fail("LIMIT","Revisión local agotada.");
  states.set(prior.ref.id,Object.freeze({revision:prior.revision+1,state:next}));
  return get(prior.ref);
 }
 if(restoreRows!==null){
  if(!Array.isArray(restoreRows)||restoreRows.length!==list().length)fail("INVALID","Cobertura de lecturas incompatible.");
  const seen=new Set();for(const row of restoreRows){if(!shape(row,["id","revision","state"])||seen.has(row.id)||!Number.isSafeInteger(row.revision)||row.revision<0)fail("INVALID","Revisión de lectura incompatible.");seen.add(row.id);work({kind:"workProject",...owner,id:row.id});const state=validateReadingState(row.state);if(!row.revision&&!equal(state,empty))fail("INVALID","Lectura sin revisión incompatible.");if(row.revision)states.set(row.id,Object.freeze({revision:row.revision,state}));}
 }
 return Object.freeze({identity,get,list,update,close(){closed=true;states.clear();}});
}
