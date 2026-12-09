import {validateScope,validatePayload,validBlockId} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// Phase 09 local candidate. Directed relations are explicit declarations,
// never semantic inference, influence claims, or proof of validity.
export const ARGUMENT_KINDS=Object.freeze(["argument","objection","response"]);
export const RELATION_PREDICATES=Object.freeze(["supports","objects_to","responds_to","qualifies","reframes","transforms","presupposes","opens_problem","exemplifies","compares"]);
const nodeKinds=["concept","problem","position","argument"],ownKinds=["position","argument"];
const MAX_RECORDS=200,MAX_HISTORY=30,MAX_RECORD_BYTES=32768,MAX_BYTES=4*1024*1024;
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const id=v=>validBlockId(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
function text(v,max=8192,optional=false){
 if(v===null&&optional)return null;
 if(typeof v!=="string"||!v.trim())fail("INVALID","Texto argumental incompatible.");
 if(new TextEncoder().encode(v).length>max)fail("LIMIT","Texto fuera del límite local.");
 return v;
}
export function createSyntheticArgumentRegister({uid,scope,readProjection,concepts,restoreHistories=null}){
 let owner;try{owner=Object.freeze({...validateScope(scope)});}catch{fail("INVALID","Ámbito argumental incompatible.");}
 const identity=Object.freeze({uid,scope:owner,synthetic:true});
 if(owner.scopeKind!=="project"||!id(uid)||typeof readProjection!=="function"||
  !equal(concepts?.identity,identity)||typeof concepts.get!=="function"||typeof concepts.list!=="function")fail("READ_ONLY","Registro sintético del proyecto requerido.");
 let closed=false,usedBytes=0,restoring=false;const restoreIds=new Set();
 const records=new Map(),histories=new Map();
 function guard(){
  if(closed)fail("SESSION_ENDED","Registro argumental cerrado.");
  const p=readProjection();
  if(!equal(p?.identity,identity)||typeof p.resolve!=="function")fail("READ_ONLY","Cuaderno de otro propietario o proyecto.");
  concepts.list("problem"); // Also fail closed when the upstream register ends.
  return p;
 }
 guard();
 function getLocal(kind,key){
  if(!ownKinds.includes(kind)||!id(key))fail("INVALID","Identidad argumental incompatible.");
  const row=records.get(kind+":"+key);if(!row)fail("NOT_FOUND","Registro argumental no disponible.");return row;
 }
 function target(v){
  if(!exact(v,["kind","scopeKind","projectId","id"])||!nodeKinds.includes(v.kind)||v.scopeKind!=="project"||v.projectId!==owner.projectId||!id(v.id))fail("INVALID","Referencia académica incompatible.");
  if(ownKinds.includes(v.kind)){if(restoring){if(!restoreIds.has(v.kind+":"+v.id))fail("NOT_FOUND","Objeto argumental no disponible.");}else getLocal(v.kind,v.id);}else concepts.get(v.kind,v.id);
  return {kind:v.kind,...owner,id:v.id};
 }
 function evidence(v,previous=[]){
  if(!Array.isArray(v))fail("INVALID","Evidencia incompatible.");
  if(v.length>20)fail("LIMIT","Demasiadas referencias de evidencia.");
  const p=guard(),seen=new Set();
  return v.map(ref=>{
   if(!["workProject","workLibrary","note"].includes(ref?.kind))fail("INVALID","Referencia de evidencia incompatible.");
   let checked;try{checked=validatePayload(ref.kind==="note"?"noteRef":"workRef",1,{ref},owner).ref;}catch{fail("INVALID","Referencia de evidencia incompatible.");}
   const key=checked.kind+":"+checked.id;if(seen.has(key))fail("INVALID","Evidencia duplicada.");seen.add(key);
   if(!restoring&&!p.resolve(checked)&&!previous.some(old=>equal(old,checked)))fail("NOT_FOUND","Evidencia no disponible.");
   return checked;
  });
 }
 function links(v,kind,key,previous=[]){
  if(!Array.isArray(v))fail("INVALID","Relaciones incompatibles.");
  if(v.length>30)fail("LIMIT","Demasiadas relaciones.");
  const seen=new Set(),pairs=new Set();
  return v.map(link=>{
   if(!exact(link,["id","predicate","to","evidenceRefs"])||!id(link.id)||seen.has(link.id)||!RELATION_PREDICATES.includes(link.predicate))fail("INVALID","Relación incompatible.");
   seen.add(link.id);
   if(link.to?.kind===kind&&link.to?.id===key)fail("INVALID","No se admite autorrelación.");
   const to=target(link.to),pair=link.predicate+":"+to.kind+":"+to.id;
   if(pairs.has(pair))fail("INVALID","Relación duplicada.");pairs.add(pair);
   const old=previous.find(l=>l.id===link.id&&l.predicate===link.predicate&&equal(l.to,to));
   return {id:link.id,predicate:link.predicate,to,evidenceRefs:evidence(link.evidenceRefs,old?.evidenceRefs)};
  });
 }
 function checked(kind,key,v,prior){
  const common=["statement","attribution","problemRef","evidenceRefs","links"];
  if(!exact(v,kind==="position"?common:[...common,"kind","premises","conclusion"]))fail("INVALID","Formulación argumental incompatible.");
  const old=prior?.data;
  const statement=text(v.statement),attribution=text(v.attribution,1000,true);
  const problemRef=v.problemRef===null?null:target(v.problemRef);
  if(problemRef&&problemRef.kind!=="problem")fail("INVALID","Se requiere una referencia a problema.");
  // Evidence is a reference, not a citation or verified author claim.
  const evidenceRefs=evidence(v.evidenceRefs,old?.statement===statement&&old?.attribution===attribution?old.evidenceRefs:[]);
  if(attribution!==null&&!evidenceRefs.length)fail("INVALID","Una atribución requiere evidencia declarada.");
  const connections=links(v.links,kind,key,old?.links);
  const base={statement,attribution,problemRef,evidenceRefs,links:connections};
  if(kind==="position")return base;
  if(!ARGUMENT_KINDS.includes(v.kind)||!Array.isArray(v.premises))fail("INVALID","Clase argumental incompatible.");
  if(v.premises.length>30)fail("LIMIT","Demasiadas premisas.");
  const seen=new Set(),premises=v.premises.map(p=>{
   if(!exact(p,["id","text"])||!id(p.id)||seen.has(p.id))fail("INVALID","Premisa incompatible.");
   seen.add(p.id);return {id:p.id,text:text(p.text)};
  });
  const required=v.kind==="objection"?"objects_to":v.kind==="response"?"responds_to":null;
  if(required&&!connections.some(l=>l.predicate===required))fail("INVALID","Declare el objeto preciso de la objeción o respuesta.");
  return {...base,kind:v.kind,premises,conclusion:text(v.conclusion,8192,true)};
 }
 function save(kind,key,data,prior){
  const record={kind,id:key,schemaVersion:1,revision:prior?prior.revision+1:1,data:checked(kind,key,data,prior)};
  if(prior&&equal(record.data,prior.data))return prior;
  const size=bytes(record),k=kind+":"+key,history=histories.get(k)??[];
  if(size>MAX_RECORD_BYTES||usedBytes+size>MAX_BYTES||history.length>=MAX_HISTORY||!prior&&records.size>=MAX_RECORDS)fail("LIMIT","Límite local alcanzado; no se descartará evidencia.");
  freeze(record);histories.set(k,[...history,record]);records.set(k,record);usedBytes+=size;return record;
 }
 function create(kind,key,data){
  guard();if(!ownKinds.includes(kind)||!id(key))fail("INVALID","Identidad argumental incompatible.");
  if(records.has(kind+":"+key))fail("CONFLICT","Identidad ya utilizada.");
  return save(kind,key,data,null);
 }
 function revise(kind,key,operation){
  guard();const prior=getLocal(kind,key);
  if(!exact(operation,["expectedRevision","data"])||!Number.isSafeInteger(operation.expectedRevision)||operation.expectedRevision<1)fail("INVALID","Revisión incompatible.");
  if(prior.revision!==operation.expectedRevision)fail("CONFLICT","La formulación cambió.");
  return save(kind,key,operation.data,prior);
 }
 function list(kind){guard();if(!ownKinds.includes(kind))fail("INVALID","Tipo argumental incompatible.");return Object.freeze([...records.values()].filter(r=>r.kind===kind));}
 function describe(kind,key){
  const p=guard(),record=getLocal(kind,key);
  return freeze({record,origin:record.data.attribution===null?"investigator":"attributed",
   evidence:record.data.evidenceRefs.map(ref=>{const item=p.resolve(ref);return {ref,status:item?"available":"unavailable",title:item?.title||item?.source?.title||null};})});
 }
 // Relation identity is scoped to its source record; these are projections
 // of explicit authored links, not an independently writable second graph.
 function relations(){
  guard();return freeze([...records.values()].flatMap(r=>r.data.links.map(l=>({
   id:l.id,from:{kind:r.kind,...owner,id:r.id},to:l.to,predicate:l.predicate,direction:"directed",origin:"manual",status:"accepted",evidenceRefs:l.evidenceRefs
  }))));
 }
 if(restoreHistories!==null){
  if(!Array.isArray(restoreHistories)||restoreHistories.length>MAX_RECORDS)fail("LIMIT","Historial argumental incompatible.");
  for(const h of restoreHistories){if(!exact(h,["kind","id","revisions"])||!ownKinds.includes(h.kind)||!id(h.id)||restoreIds.has(h.kind+":"+h.id)||!Array.isArray(h.revisions)||!h.revisions.length||h.revisions.length>MAX_HISTORY)fail("INVALID","Historial argumental incompatible.");restoreIds.add(h.kind+":"+h.id);}
  restoring=true;
  try{for(const h of restoreHistories){let prior=null;for(const row of h.revisions){const next=save(h.kind,h.id,row.data,prior);if(!equal(next,row)||next===prior)fail("INVALID","Revisión argumental no canónica.");prior=next;}}}finally{restoring=false;restoreIds.clear();}
 }
 return Object.freeze({identity,create,revise,list,describe,relations,get(kind,key){guard();return getLocal(kind,key);},
  history(kind,key){guard();getLocal(kind,key);return Object.freeze(histories.get(kind+":"+key).slice());},
  close(){closed=true;records.clear();histories.clear();usedBytes=0;}});
}
