import {validateScope,validatePayload,validBlockId} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// Phase 08, synthetic-only, no persistence or new block types.
const MAX_ENTITIES=200,MAX_REVISIONS=30,MAX_BYTES=4*1024*1024,MAX_RECORD_BYTES=32768;
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const id=v=>validBlockId(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);
function text(v,max,{optional=false}={}){
 if(optional&&v===null)return null;
 if(typeof v!=="string"||!v.trim())fail("INVALID","Texto académico incompatible.");
 if(new TextEncoder().encode(v).length>max)fail("LIMIT","Texto fuera del límite local.");
 return v;
}
function locator(v){
 if(v===null)return null;
 if(!exact(v,["kind","value"])||!["page","paragraph","section","other"].includes(v.kind))fail("INVALID","Localizador incompatible.");
 return {kind:v.kind,value:text(v.value,500)};
}
function sourceRef(v,scope){
 if(!["workProject","workLibrary","note"].includes(v?.kind))fail("INVALID","Referencia de procedencia incompatible.");
 try{return validatePayload(v.kind==="note"?"noteRef":"workRef",1,{ref:v},scope).ref;}
 catch{fail("INVALID","Referencia de procedencia incompatible.");}
}
function bounded(record){
 if(bytes(record)>MAX_RECORD_BYTES)fail("LIMIT","Registro fuera del presupuesto local.");
 return freeze(record);
}
export function createSyntheticConceptProblemRegister({uid,scope,readProjection,protocol,restoreHistories=null}){
 let owner;try{owner=Object.freeze({...validateScope(scope)});}catch{fail("INVALID","Ámbito incompatible.");}
 const identity=Object.freeze({uid,scope:owner,synthetic:true});
 if(owner.scopeKind!=="project"||!id(uid)||typeof readProjection!=="function"||
    !equal(protocol?.identity,identity)||typeof protocol.question!=="function")fail("READ_ONLY","Proyecto sintético requerido.");
 let closed=false,usedBytes=0,restoring=false;const restoreIds=new Set();
 const records=new Map(),histories=new Map();
 function guard(){if(closed)fail("SESSION_ENDED","Registro cerrado.");}
 function projection(){
  guard();const p=readProjection();
  if(!equal(p?.identity,identity)||typeof p.resolve!=="function")fail("READ_ONLY","Cuaderno de otro propietario o proyecto.");
  return p;
 }
 projection();
 function get(kind,key){
  guard();if(!["concept","problem"].includes(kind)||!id(key))fail("INVALID","Identidad académica incompatible.");
  const row=records.get(kind+":"+key);if(!row)fail("NOT_FOUND","Registro no disponible.");return row;
 }
 function concept(value,prior){
  if(!exact(value,["label","language","definitions","tags"])||!Array.isArray(value.definitions)||!Array.isArray(value.tags))fail("INVALID","Concepto incompatible.");
  if(value.definitions.length>20||value.tags.length>20)fail("LIMIT","Demasiadas definiciones o etiquetas.");
  const p=projection(),seen=new Set();
  const definitions=value.definitions.map(d=>{
   if(!exact(d,["id","kind","text","attribution","sourceRef","locator"])||!id(d.id)||seen.has(d.id)||!["authorDefinition","ownReflection"].includes(d.kind))fail("INVALID","Definición incompatible.");
   seen.add(d.id);
   const body=text(d.text,8192);
   if(d.kind==="ownReflection"){
    if(d.attribution!==null||d.sourceRef!==null||d.locator!==null)fail("INVALID","La reflexión propia no es una definición atribuida.");
    return {id:d.id,kind:d.kind,text:body,attribution:null,sourceRef:null,locator:null};
   }
   const ref=sourceRef(d.sourceRef,owner),attribution=text(d.attribution,1000),loc=locator(d.locator);
   const next={id:d.id,kind:d.kind,text:body,attribution,sourceRef:ref,locator:loc};
   const old=prior?.data.definitions.find(item=>item.id===d.id);
   // A previously registered unavailable source survives unchanged. A new
   // attribution or modification requires a resolvable exact reference.
   if(!restoring&&!p.resolve(ref)&&!equal(old,next))fail("NOT_FOUND","Fuente no disponible para esta definición.");
   return next;
  });
  const tags=value.tags.map(v=>text(v,120));if(new Set(tags).size!==tags.length)fail("INVALID","Etiquetas duplicadas.");
  return {label:text(value.label,500),language:text(value.language,100,{optional:true}),definitions,tags};
 }
 function problem(key,value){
  if(!exact(value,["formulation","context","status","parentProblemId","questionLink"])||
     !["active","archived"].includes(value.status)||typeof value.questionLink!=="boolean")fail("INVALID","Problema incompatible.");
  // A linked problem resolves the canonical question on demand; there is no
  // shadow question or implicit conversion of independent formulations.
  if(value.questionLink&&value.formulation!==null)fail("INVALID","La pregunta canónica no se duplica.");
  const formulation=value.questionLink?null:text(value.formulation,8192);
  const context=text(value.context,8192,{optional:true});
  const parent=value.parentProblemId;
  if(parent!==null){
   if(!id(parent)||parent===key)fail("INVALID","Jerarquía de problemas incompatible.");
   if(restoring){if(!restoreIds.has("problem:"+parent))fail("NOT_FOUND","Problema superior no disponible.");}else{
   const seen=new Set([key]);let cursor=parent;
   while(cursor!==null){if(seen.has(cursor))fail("INVALID","Ciclo de problemas.");seen.add(cursor);cursor=get("problem",cursor).data.parentProblemId;}}
  }
  return {formulation,context,status:value.status,parentProblemId:parent,questionLink:value.questionLink};
 }
 function checked(kind,key,data,prior){return kind==="concept"?concept(data,prior):problem(key,data);}
 function save(kind,key,revision,data,prior){
  const record=bounded({id:key,kind,schemaVersion:1,revision,data:checked(kind,key,data,prior)});
  if(prior&&equal(record.data,prior.data))return prior;
  const k=kind+":"+key,history=histories.get(k)??[];
  const size=bytes(record);
  if(history.length>=MAX_REVISIONS||usedBytes+size>MAX_BYTES)fail("LIMIT","Historial local lleno; no se descartarán registros.");
  if(!prior&&records.size>=MAX_ENTITIES)fail("LIMIT","Límite local de registros.");
  histories.set(k,[...history,record]);records.set(k,record);usedBytes+=size;return record;
 }
 function create(kind,key,data){
  projection();if(!["concept","problem"].includes(kind)||!id(key))fail("INVALID","Identidad académica incompatible.");
  if(records.has(kind+":"+key))fail("CONFLICT","Identidad ya utilizada.");
  return save(kind,key,1,data,null);
 }
 function revise(kind,key,operation){
  projection();const prior=get(kind,key);
  if(!exact(operation,["expectedRevision","data"])||!Number.isSafeInteger(operation.expectedRevision)||operation.expectedRevision<1)fail("INVALID","Revisión incompatible.");
  if(operation.expectedRevision!==prior.revision)fail("CONFLICT","El registro cambió.");
  return save(kind,key,prior.revision+1,operation.data,prior);
 }
 function describe(kind,key,projectObservation){
  const p=projection(),record=get(kind,key);
  if(kind==="problem")return freeze({record,formulation:record.data.questionLink?protocol.question(projectObservation):record.data.formulation});
  return freeze({record,definitions:record.data.definitions.map(d=>{
   const item=d.sourceRef?p.resolve(d.sourceRef):null;
   return {definition:d,origin:d.kind==="ownReflection"?"investigator":"attributed",sourceStatus:d.sourceRef?(item?"available":"unavailable"):"notApplicable",
    sourceTitle:item?.title||item?.source?.title||null,locatorStatus:d.kind==="ownReflection"?"notApplicable":d.locator?"declared":"unknown"};
  })});
 }
 function list(kind){projection();if(!["concept","problem"].includes(kind))fail("INVALID","Tipo incompatible.");return Object.freeze([...records.values()].filter(r=>r.kind===kind));}
 if(restoreHistories!==null){
  if(!Array.isArray(restoreHistories)||restoreHistories.length>MAX_ENTITIES)fail("LIMIT","Historial académico incompatible.");
  for(const h of restoreHistories){if(!exact(h,["kind","id","revisions"])||!["concept","problem"].includes(h.kind)||!id(h.id)||restoreIds.has(h.kind+":"+h.id)||!Array.isArray(h.revisions)||!h.revisions.length||h.revisions.length>MAX_REVISIONS)fail("INVALID","Historial académico incompatible.");restoreIds.add(h.kind+":"+h.id);}
  restoring=true;
  try{for(const h of restoreHistories){let prior=null;for(const row of h.revisions){const next=save(h.kind,h.id,prior?prior.revision+1:1,row.data,prior);if(!equal(next,row)||next===prior)fail("INVALID","Revisión académica no canónica.");prior=next;}}}finally{restoring=false;restoreIds.clear();}
  // Cross-record chronology is not in the archive. Validate the final hierarchy, not a fabricated historical timeline.
  for(const row of records.values())if(row.kind==="problem")problem(row.id,row.data);
 }
 return Object.freeze({identity,create,revise,question(observation){projection();return protocol.question(observation);},get(kind,key){projection();return get(kind,key);},list,describe,
  history(kind,key){projection();get(kind,key);return Object.freeze(histories.get(kind+":"+key).slice());},
  close(){closed=true;records.clear();histories.clear();usedBytes=0;}});
}
