import {validatePayload,validBlockId} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";
import {captureNoteSource,noteDocumentId} from "../../research-notes-model.js";
import {workBibliographicDefaults,normalizeWorkBibliography,editionFields,bibKeys} from "../../research-work-bibliography.js";
import {formatApa} from "../../research-citations-apa.js";

// 06A.2: snapshot-only bibliographic view. A private default is not proof
// of consultation; a note/citation's edition evidence is never updated here.
const MAX_RECORDS=2000,MAX_BYTES=8*1024*1024;
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const editionKeys=Object.values(editionFields);
const bibliographyKeys=["kind","noAuthor",...bibKeys];
const invalid=()=>fail("INVALID","Ficha bibliográfica incompatible.");
export function privateReadingBibliographyFields(raw){
 if(!plain(raw)||Object.keys(raw).some(k=>!["id","edition","bibliography","updatedAt"].includes(k))||
    !plain(raw.edition)||!plain(raw.bibliography))invalid();
 const normalized=normalizeWorkBibliography(raw);
 // Existing store writes normalized fields. Unknown/malformed fields are
 // reported instead of silently dropping or repairing a legacy record.
 for(const [group,allowed] of [["edition",editionKeys],["bibliography",bibliographyKeys]]){
  for(const [k,v] of Object.entries(raw[group])){
   if(!allowed.includes(k)||normalized[group][k]!==v)invalid();
  }
 }
 if(normalized.bibliography.noAuthor&&normalized.bibliography.authors)invalid();
 if(normalized.bibliography.doi&&!/^10\.\d{4,9}\/\S+$/i.test(normalized.bibliography.doi.replace(/^https?:\/\/(?:dx\.)?doi\.org\//i,"")))invalid();
 return normalized;
}
function preview(fields,origin,extra=[]){
 // Never give the formatter catalog fallback for a saved private edition.
 // Registered defaults explicitly carry their own source metadata.
 const apa=formatApa({type:"reflection",source:{},edition:fields.edition,bibliography:fields.bibliography});
 const warnings=[...apa.warnings,...extra];
 return freeze({origin,reference:apa.referenceReady&&!extra.length?apa.reference:null,
  referenceReady:apa.referenceReady&&!extra.length,needsReview:warnings.length>0,warnings});
}
// Internal, shared pure projection. Authorization is owned by its caller.
export function buildReadingBibliography({projection,works,bibliographies}){
 const owner=projection.identity.scope;
 const snapshot={works,bibliographies};
 if(!Array.isArray(snapshot.bibliographies)||snapshot.bibliographies.length>MAX_RECORDS)fail("LIMIT","Fichas fuera del límite local.");
 const assignments=new Map(projection.entries("workRef").filter(e=>e.payload.ref.kind==="workProject").map(e=>[e.payload.ref.id,e.payload.ref]));
 const rawWorks=new Map(snapshot.works.filter(w=>assignments.has(w?.id)).map(w=>[w.id,w]));
 const privateRows=new Map(),seen=new Set(),rows=new Map(),issues=projection.issues().filter(i=>i.kind==="workProject").map(i=>freeze({id:i.id,reason:i.reason}));
 let bytes=0,closed=false;
 function issue(id,reason){issues.push(freeze({id,reason}));}
 for(const raw of snapshot.bibliographies){
  let id;try{id=noteDocumentId(raw?.id);}catch{issue(null,"invalidIdentity");continue;}
  if(seen.has(id))fail("INVALID","Identidad bibliográfica duplicada.");seen.add(id);
  // Account-wide records not assigned here are not visible through this view.
  if(!assignments.has(id))continue;
  try{privateRows.set(id,privateReadingBibliographyFields(raw));}
  catch{privateRows.set(id,null);issue(id,"invalidPrivateRecord");}
 }
 for(const [id,ref] of assignments){
  const raw=rawWorks.get(id),work=projection.resolve(ref);
  let registered=null;
  try{
   const source=captureNoteSource(raw),fields=workBibliographicDefaults(raw);
   const authors=raw.recordSnapshot?.authors?.length?raw.recordSnapshot.authors:raw.authors;
   const extra=Array.isArray(authors)&&authors.length>40?["Autoría del registro supera el límite del formateador existente; revise la ficha."]:[];
   registered=freeze({source,fields,apa:preview(fields,"registered",extra)});
  }catch{issue(id,"invalidRegisteredMetadata");}
  const hasPrivate=privateRows.has(id),fields=privateRows.get(id);
  const privateRecord=fields?freeze({fields,apa:preview(fields,"privateRecord")}):null;
  const row=freeze({ref,title:work.title,registered,privateRecord,
   privateStatus:!hasPrivate?"absent":fields?"available":"incompatible",
   consultation:"notEstablished"});
  bytes+=new TextEncoder().encode(JSON.stringify(row)).length;
  if(bytes>MAX_BYTES)fail("LIMIT","Proyección bibliográfica fuera del presupuesto local.");
  rows.set(id,row);
 }
 // Only detached, bounded read-only descriptors survive construction.
 privateRows.clear();rawWorks.clear();
 function guard(){if(closed)fail("SESSION_ENDED","Consulta bibliográfica cerrada.");}
 function get(ref){
  guard();
  let checked;
  try{checked=validatePayload("workRef",1,{ref},owner).ref;}catch{fail("INVALID","Referencia bibliográfica incompatible.");}
  if(checked.kind!=="workProject")fail("INVALID","Referencia bibliográfica incompatible.");
  const row=rows.get(checked.id);
  if(!row)fail("NOT_FOUND","Lectura no disponible.");
  return row;
 }
 return Object.freeze({identity:projection.identity,get,list(){guard();return freeze([...rows.values()]);},
  issues(){guard();return freeze(issues.slice());},close(){closed=true;rows.clear();issues.length=0;}});
}

// Explicit, bounded exact-ID lookup plan, not a collection query.
export const MAX_AUTHORIZED_BIBLIOGRAPHIES=200;
export function assignedBibliographyIds(works){
 if(!Array.isArray(works)||works.length>MAX_RECORDS)fail("LIMIT","Asignaciones fuera del límite.");
 const ids=new Set(),seen=new Set();
 for(const w of works){
  const id=w?.id;
  if(typeof id!=="string")continue;
  if(seen.has(id))fail("INVALID","Asignación duplicada.");seen.add(id);
  if(validBlockId(id)&&!/^__.*__$/.test(id)&&!["constructor","prototype"].includes(id))ids.add(id);
 }
 if(ids.size>MAX_AUTHORIZED_BIBLIOGRAPHIES)fail("LIMIT","Demasiadas fichas para una carga; se requiere paginación.");
 return Object.freeze([...ids].sort());
}
export function reconcileReadingBibliographies({works,worksAfter,observations}){
 const ids=assignedBibliographyIds(works);
 const nextIds=assignedBibliographyIds(worksAfter);
 // Comparison by canonical identity, not query ordering. This is two
 // observations, not a guarantee of atomicity or detection of ABA.
 const sorted=rows=>rows.slice().sort((a,b)=>String(a?.id).localeCompare(String(b?.id)));
 if(!equal(ids,nextIds)||!equal(sorted(works),sorted(worksAfter)))fail("CONFLICT","Las asignaciones cambiaron durante la consulta.");
 if(!Array.isArray(observations)||observations.length!==ids.length)fail("INVALID","Cobertura bibliográfica incompleta.");
 const expected=new Set(ids),found=[];
 for(const row of observations){
  if(!plain(row)||Object.keys(row).length!==3||!Object.hasOwn(row,"id")||!Object.hasOwn(row,"exists")||!Object.hasOwn(row,"record")||!expected.delete(row.id)||typeof row.exists!=="boolean")fail("INVALID","Observación bibliográfica incompatible.");
  if(!row.exists){if(row.record!==null)fail("INVALID","Ausencia bibliográfica incompatible.");continue;}
  if(!plain(row.record)||row.record.id!==row.id)fail("INVALID","Identidad bibliográfica incompatible.");
  found.push(row.record);
 }
 if(expected.size)fail("INVALID","Cobertura bibliográfica incompleta.");
 return found;
}
