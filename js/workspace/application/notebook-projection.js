import {validateScope,validatePayload,validBlockId} from "../domain/block-schema.js";
import {noteDocumentId,NOTE_SCHEMA_VERSION,NOTE_TYPES,LOCATOR_TYPES} from "../../research-notes-model.js";

// Read-only boundary for the existing private notebook, not a second store.
// Only synthetic snapshots are accepted in this cut. Authorization of a
// real snapshot must be established by a future owner-bound read port.
const MAX_RECORDS=2000,MAX_BYTES=8*1024*1024;
const kinds=new Set(["workLibrary","workProject","note"]);
const plain=v=>v!==null&&typeof v==="object"&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
function fail(message){throw new TypeError(message);}
function exactText(value,max,required=false){
 if(typeof value!=="string"||value.length>max||required&&!value.trim())fail("Texto heredado inválido.");
 return value;
}
function optionalText(value,max){return value==null?null:exactText(value,max);}
function copyMetadata(value,depth=0){
 if(depth>8)fail("Metadatos demasiado profundos.");
 if(value===null||typeof value==="boolean"||typeof value==="string")return value;
 if(typeof value==="number"&&Number.isFinite(value))return value;
 if(Array.isArray(value)&&value.length<=100)return value.map(v=>copyMetadata(v,depth+1));
 if(!plain(value)||Object.keys(value).length>100)fail("Metadatos heredados inválidos.");
 const out=Object.create(null);
 for(const [key,val] of Object.entries(value)){
  if(["__proto__","constructor","prototype"].includes(key))fail("Clave inválida.");
  out[key]=copyMetadata(val,depth+1);
 }
 return out;
}
function metadata(value){return value==null?null:copyMetadata(value);}
function safeRecordId(v){return noteDocumentId(v);}
function sourceOf(n){
 const s=n.source;if(!plain(s))fail("Nota sin fuente.");
 return {workId:safeRecordId(s.workId),title:exactText(s.title,600,true),metadata:metadata(s)};
}
function readNote(n){
 if(!plain(n)||n.schemaVersion!==NOTE_SCHEMA_VERSION||!NOTE_TYPES.includes(n.type))fail("Nota no compatible.");
 const source=sourceOf(n),body=exactText(n.body,24000,true);
 if(!plain(n.locator)||!LOCATOR_TYPES.includes(n.locator.type))fail("Localizador inválido.");
 const locator={type:n.locator.type,value:exactText(n.locator.value,120,n.type==="quote")};
 // No invented revision, metadata normalization, or quote generation.
 return {id:safeRecordId(n.id),type:n.type,title:optionalText(n.title,240),body,source,locator,edition:metadata(n.edition),bibliography:metadata(n.bibliography),revision:Number.isSafeInteger(n.revision)&&n.revision>0?n.revision:null};
}
function readWork(w){
 if(!plain(w))fail("Obra no compatible.");
 return {id:safeRecordId(w.id),title:exactText(w.title??w.recordSnapshot?.title,600,true),authors:metadata(w.authors??w.recordSnapshot?.authors),year:metadata(w.year??w.recordSnapshot?.year),sourceRecordId:optionalText(w.sourceRecordId??w.recordSnapshot?.id,700)};
}
function buildIndex(records,read,kind,scope,issues,budget){
 if(!Array.isArray(records)||records.length>MAX_RECORDS)fail("Colección fuera del límite.");
 const index=new Map(),seen=new Set();
 // Reject duplicate identity across the entire collection, even if one
 // record is malformed. Do not select an arbitrary occurrence.
 for(const raw of records){
  let id;try{id=safeRecordId(raw?.id);}catch{issues.push({kind,id:null,reason:"invalidIdentity"});continue;}
  if(seen.has(id))fail("Identidad heredada duplicada.");seen.add(id);
  if(!validBlockId(id)){issues.push({kind,id,reason:"unsupportedIdentity"});continue;}
  let record;try{record=read(raw);}catch{issues.push({kind,id,reason:"invalidRecord"});continue;}
  const ref=kind==="workLibrary"?{kind,scopeKind:"library",id}:{kind,...scope,id};
  const result=freeze({ref,...record});
  budget.bytes+=new TextEncoder().encode(JSON.stringify(result)).length;
  if(budget.bytes>MAX_BYTES)fail("Proyección fuera del presupuesto local.");
  index.set(id,result);
 }
 return index;
}
export function createNotebookProjection({uid,scope,snapshot}){
 safeRecordId(uid);const owner=freeze({...validateScope(scope)});
 if(!plain(snapshot)||snapshot.synthetic!==true||snapshot.uid!==uid||snapshot.projectId!==(owner.projectId??null))fail("Snapshot sintético de cuenta y ámbito requerido.");
 if(owner.scopeKind==="personal"&&(!Array.isArray(snapshot.works)||snapshot.works.length||!Array.isArray(snapshot.notes)||snapshot.notes.length))fail("El cuaderno heredado requiere proyecto.");
 const issues=[],budget={bytes:0};
 const indexes=new Map([["workLibrary",buildIndex(snapshot.library,readWork,"workLibrary",owner,issues,budget)],["workProject",buildIndex(snapshot.works,readWork,"workProject",owner,issues,budget)],["note",buildIndex(snapshot.notes,readNote,"note",owner,issues,budget)]]);
 function resolve(ref){
  if(!plain(ref)||!kinds.has(ref.kind))return null;
  const type=ref.kind==="note"?"noteRef":"workRef";
  try{validatePayload(type,1,{ref},owner);}catch{return null;}
  return indexes.get(ref.kind).get(ref.id)??null;
 }
 function entries(type){
  const choices=type==="noteRef"?["note"]:type==="workRef"?["workProject","workLibrary"]:[];
  const result=[];
  for(const kind of choices)for(const item of indexes.get(kind).values()){
   // Picker key is typed; a library ID may equal an assignment ID.
   const title=item.title?.trim()?item.title:item.source.title;
   result.push(freeze({id:kind+":"+item.id,title,detail:kind==="note"?item.type+" · "+item.source.title:kind==="workLibrary"?"Biblioteca privada":"Lectura del proyecto",type,payload:validatePayload(type,1,{ref:item.ref},owner)}));
  }
  return freeze(result);
 }
 function select(type,id){const item=entries(type).find(e=>e.id===id);if(!item)fail("Referencia no disponible.");return item;}
 function describe(block){
  if(!["workRef","noteRef","citationRef"].includes(block?.type))return null;
  const ref=block.type==="citationRef"?block.payload?.sourceRef:block.payload?.ref;
  const item=resolve(ref);
  return freeze({ref:ref?metadata(ref):null,item,title:item?.title||item?.source?.title||"Referencia no disponible",available:!!item,synthetic:true});
 }
 function citationEvidence(ref){
  const note=resolve(ref);
  if(!note||note.ref.kind!=="note"||note.type!=="quote")return null;
  // The existing note retains the source snapshot even when the work is
  // removed. This is evidence for a future explicit citation operation,
  // not a citationRef payload and never auto-inserted.
  return freeze({noteRef:note.ref,noteRevision:note.revision,literal:note.body,source:note.source,edition:note.edition,bibliography:note.bibliography,locator:note.locator,sourceAvailable:!!resolve({kind:"workProject",...owner,id:note.source.workId})});
 }
 return Object.freeze({identity:freeze({uid,scope:owner,synthetic:true}),resolve,entries,select,describe,citationEvidence,issues:()=>freeze(issues.slice())});
}
