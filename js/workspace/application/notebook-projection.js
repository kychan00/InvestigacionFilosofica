import {validateScope,validatePayload,validBlockId} from "../domain/block-schema.js";
import {noteDocumentId,noteScope,NOTE_SCHEMA_VERSION,NOTE_TYPES,LOCATOR_TYPES} from "../../research-notes-model.js";
import {repositoryFail as readFail} from "./workspace-repository-contract.js";
import {buildAuthorizedReadingProjection,checkReadingProjectBoundaries} from "./authorized-reading-projection.js";
import {buildReadingBibliography,reconcileReadingBibliographies} from "./reading-bibliography-core.js";

// Read-only boundary for the existing private notebook, not a second store.
// Public synthetic factory remains isolated. The separate emulator-only
// session below owns authorization checks around the private index builder.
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
 return buildProjection({uid,owner,snapshot,identity:freeze({uid,scope:owner,synthetic:true})});
}
function buildProjection({uid,owner,snapshot,identity}){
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
  return freeze({ref:ref?metadata(ref):null,item,title:item?.title||item?.source?.title||"Referencia no disponible",available:!!item,synthetic:identity.synthetic});
 }
 function citationEvidence(ref){
  const note=resolve(ref);
  if(!note||note.ref.kind!=="note"||note.type!=="quote")return null;
  // The existing note retains the source snapshot even when the work is
  // removed. This is evidence for a future explicit citation operation,
  // not a citationRef payload and never auto-inserted.
  return freeze({noteRef:note.ref,noteRevision:note.revision,literal:note.body,source:note.source,edition:note.edition,bibliography:note.bibliography,locator:note.locator,sourceAvailable:!!resolve({kind:"workProject",...owner,id:note.source.workId})});
 }
 return Object.freeze({identity,resolve,entries,select,describe,citationEvidence,issues:()=>freeze(issues.slice())});
}

// Emulator-only candidate port. The trusted adapter (next cut) must use
// authenticated SDK server reads, canonical document IDs, limit+1 queries,
// project checks before/after collections, and change-only owner events.
// The driver contract is NOT a security boundary or proof of authentication.
// No runtime Firebase import, write method, production flag or cache fallback.
export function createEmulatorNotebookReadSession({uid,scope,driver,onInvalidate=()=>{},readTimeoutMs=15000,includeReadings=false,includeReadingBibliography=false}){
 safeRecordId(uid);
 if(!Number.isSafeInteger(readTimeoutMs)||readTimeoutMs<1||readTimeoutMs>60000)readFail("INVALID","Plazo de lectura inválido.");
 const owner=freeze({...validateScope(scope)});
 if(typeof includeReadingBibliography!=="boolean"||includeReadingBibliography&&!includeReadings||typeof includeReadings!=="boolean"||includeReadings&&owner.scopeKind!=="project")readFail("INVALID","Consulta de lecturas requiere proyecto.");
 if(driver?.environment!=="emulator"||typeof driver.readContext!=="function"||
    typeof driver.subscribeOwnerChange!=="function"||typeof driver.readBundle!=="function"||
    typeof onInvalidate!=="function")readFail("INVALID","Puerto de lectura de emulador requerido.");
 const context=driver.readContext();
 if(context?.uid!==uid||context.emailVerified!==true||typeof context.epoch!=="string"||!context.epoch)readFail("READ_ONLY","Se requiere propietario verificado.");
 const epoch=context.epoch,identity=freeze({uid,scope:owner,synthetic:false,environment:"emulator",epoch});
 const project=owner.scopeKind==="project"?noteScope(uid,owner.projectId):null;
 const request=freeze({uid,scope:owner,epoch,limit:MAX_RECORDS+1,...(includeReadings?{includeReadings:true}:{}),...(includeReadingBibliography?{includeReadingBibliography:true}:{}),paths:{
  library:["users",uid,"library"],project,works:project?[...project,"works"]:null,notes:project?[...project,"notes"]:null
 }});
 let ended=false,generation=0,pending=null,current=null,backing=null,unsubscribe=null;
 const observers=new Set();
 function clear(reason,terminal=false){
  if(ended)return;
  ended=terminal;generation++;const flight=pending;pending=null;current=null;backing=null;flight?.abort();
  if(terminal){const stop=unsubscribe;unsubscribe=null;try{stop?.();}catch{/* invalidate locally even if adapter cleanup fails */}}
  try{onInvalidate(reason);}catch{/* UI failure does not restore authority */}
  for(const observer of [...observers]){try{observer(reason);}catch{/* notify other consumers */}}
  if(terminal)observers.clear();
 }
 function assertOwner(){
  if(ended)readFail("SESSION_ENDED","La sesión de consulta terminó.");
  let next;try{next=driver.readContext();}catch{clear("owner",true);readFail("SESSION_ENDED","La sesión de consulta terminó.");}
  if(ended||next?.uid!==uid||next.emailVerified!==true||next.epoch!==epoch){
   clear("owner",true);readFail("SESSION_ENDED","La sesión de consulta terminó.");
  }
 }
 function assertGeneration(token){
  assertOwner();
  if(token!==generation)readFail("SESSION_ENDED","La lectura dejó de estar vigente.");
 }
 function verifiedPart(part){
  return plain(part)&&part.fromCache===false&&part.hasPendingWrites===false;
 }
 function activeProject(part){
  return verifiedPart(part)&&part.id===owner.projectId&&part.exists===true&&part.deleting!==true&&part.purging!==true;
 }
 function records(part){
  if(!verifiedPart(part)||!Array.isArray(part.records))readFail("OFFLINE","Se requiere lectura confirmada por el servidor.");
  if(part.records.length>MAX_RECORDS)readFail("LIMIT","Colección fuera del límite; no se recortarán resultados.");
  return part.records;
 }
 function checkedBundle(bundle){
  if(!plain(bundle)||bundle.uid!==uid||bundle.epoch!==epoch||bundle.projectId!==(owner.projectId??null))readFail("CONFLICT","Respuesta de otra cuenta o ámbito.");
  if(project){
   if(!activeProject(bundle.projectBefore)||!activeProject(bundle.projectAfter))readFail("NOT_FOUND","El proyecto no está disponible o no está confirmado.");
  }else if(bundle.projectBefore!==null||bundle.projectAfter!==null||bundle.works!==null||bundle.notes!==null){
   readFail("INVALID","La mesa personal no admite notas de un proyecto.");
  }
  const snapshot={library:records(bundle.library),works:project?records(bundle.works):[],notes:project?records(bundle.notes):[]};
  if(includeReadings){
   if(bundle.includeReadings!==true)readFail("INVALID","Capacidad de lecturas no confirmada.");
   snapshot.readingProject=checkReadingProjectBoundaries(bundle.projectBefore,bundle.projectAfter);
  }
  if(includeReadingBibliography){
   if(bundle.includeReadingBibliography!==true||!verifiedPart(bundle.bibliographies))readFail("OFFLINE","Fichas no confirmadas.");
   snapshot.bibliographies=reconcileReadingBibliographies({works:snapshot.works,worksAfter:records(bundle.worksAfter),observations:bundle.bibliographies.records});
  }
  return snapshot;
 }
 function wrap(token){
  const result={identity};
  for(const method of ["resolve","entries","select","describe","citationEvidence","issues"])result[method]=(...args)=>{
   assertGeneration(token);if(!backing)readFail("SESSION_ENDED","La lectura dejó de estar vigente.");return backing[method](...args);
  };
  if(includeReadings)for(const method of ["readingList","readingGet","readingIssues"])result[method]=(...args)=>{
   assertGeneration(token);if(!backing)readFail("SESSION_ENDED","La lectura dejó de estar vigente.");return backing[method](...args);
  };
  if(includeReadingBibliography)for(const method of ["readingBibliographyList","readingBibliographyGet","readingBibliographyIssues"])result[method]=(...args)=>{
   assertGeneration(token);if(!backing)readFail("SESSION_ENDED","La lectura dejó de estar vigente.");return backing[method](...args);
  };
  return Object.freeze(result);
 }
 async function read(){
  assertOwner();clear("refresh");assertOwner();
  const token=generation,controller=new AbortController();pending=controller;
  let timeout,stopAbort;
  try{
   // The SDK may not support physical request cancellation. Race the local
   // lease, consuming late rejection/fulfilment without publishing it.
   const cancelled=new Promise((_,reject)=>{
    stopAbort=()=>reject(Object.assign(new Error("Lectura cancelada."),{code:"SESSION_ENDED"}));
    controller.signal.addEventListener("abort",stopAbort,{once:true});
   });
   const deadline=new Promise((_,reject)=>{
    timeout=setTimeout(()=>{
     reject(Object.assign(new Error("Plazo de lectura agotado."),{code:"OFFLINE"}));
    },readTimeoutMs);
   });
   let flight;
   try{flight=Promise.resolve(driver.readBundle(request,{signal:controller.signal}));}
   catch(error){flight=Promise.reject(error);}
   const bundle=await Promise.race([flight,cancelled,deadline]);
   assertGeneration(token);
   const snapshot=checkedBundle(bundle);
   const projection=buildProjection({uid,owner,snapshot,identity});
   assertGeneration(token);
   if(includeReadings){
    const reading=buildAuthorizedReadingProjection({projection,works:snapshot.works,project:snapshot.readingProject});
    assertGeneration(token);
    const bibliography=includeReadingBibliography?buildReadingBibliography({projection,works:snapshot.works,bibliographies:snapshot.bibliographies}):null;
    assertGeneration(token);
    backing=Object.freeze({...projection,readingList:reading.list,readingGet:reading.get,readingIssues:reading.issues,
     ...(bibliography?{readingBibliographyList:bibliography.list,readingBibliographyGet:bibliography.get,readingBibliographyIssues:bibliography.issues}:{})});
   }else backing=projection;
   current=wrap(token);return current;
  }catch(error){
   if(token===generation&&!ended)clear("readFailed");
   // Never expose adapter errors that may contain document data.
   if(["SESSION_ENDED","CONFLICT","NOT_FOUND","OFFLINE","LIMIT","INVALID","READ_ONLY"].includes(error?.code))readFail(error.code,"No se pudo confirmar la lectura del cuaderno.");
   readFail("INVALID","No se pudo confirmar la lectura del cuaderno.");
  }finally{clearTimeout(timeout);if(stopAbort)controller.signal.removeEventListener("abort",stopAbort);if(pending===controller)pending=null;}
 }
 // Change-only notification, not an initial auth snapshot. Any owner event
 // terminates the lease even if the same UID later returns.
 const stop=driver.subscribeOwnerChange(()=>clear("owner",true));
 if(typeof stop!=="function"){clear("owner",true);readFail("INVALID","Suscripción de propietario inválida.");}
 if(ended){stop();readFail("SESSION_ENDED","La sesión de consulta terminó.");}
 unsubscribe=stop;
 try{assertOwner();}catch(error){clear("owner",true);throw error;}
 return Object.freeze({identity,read,invalidate(){clear("data");},disconnect(){clear("offline");},
  subscribeInvalidation(observer){assertOwner();if(typeof observer!=="function")readFail("INVALID","Observador inválido.");observers.add(observer);return()=>observers.delete(observer);},
  get current(){assertOwner();return current;},get ended(){return ended;},destroy(){clear("closed",true);}
 });
}
