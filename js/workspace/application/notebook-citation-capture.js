import {BLOCK_BYTES,validateScope,validatePayload} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
import {formatApa} from "../../research-citations-apa.js";
// Intermediate capture format, not a writable block or Firestore record.
// Preserve evidence, including the distinction between absent and empty.
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const own=(v,k)=>Object.hasOwn(v,k);
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const invalid=()=>fail("INVALID","Captura académica incompatible.");
function shape(v,required,optional=[]){
 if(!plain(v)||required.some(k=>!own(v,k))||Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))invalid();
}
function text(v,max,required=false){if(typeof v!=="string"||v.length>max||required&&!v.trim())invalid();return v;}
function year(v){if(v!==null&&(!Number.isInteger(v)||v<1||v>9999))invalid();}
function url(v){text(v,2048);if(!v)return;try{const u=new URL(v);if(!/^https?:\/\//i.test(v)||!["http:","https:"].includes(u.protocol)||u.username||u.password||/[\u0000-\u0020\u007f\\]/u.test(v))invalid();}catch{invalid();}}
const sourceText={sourceRecordId:700,type:120,journal:500,doi:300,volume:80,issue:80,publicationPages:100,publisher:500,institution:500,thesisType:120,editionLabel:240,translator:500};
const editionText={label:240,translator:500,publisher:500};
const bibText={authors:12000,title:600,journal:500,volume:80,issue:80,pages:100,publisher:500,institution:500,thesisType:120,doi:300};
function fields(v,spec){for(const [k,max] of Object.entries(spec))if(own(v,k))text(v[k],max);}
function source(v,ref){
 shape(v,["workId","title"],[...Object.keys(sourceText),"authors","year","originalYear","url"]);
 if(v.workId!==ref.id)invalid();text(v.title,600,true);fields(v,sourceText);
 for(const k of ["year","originalYear"])if(own(v,k))year(v[k]);
 if(own(v,"url"))url(v.url);
 if(own(v,"authors")){
  if(!Array.isArray(v.authors)||v.authors.length>40)invalid();
  for(const a of v.authors){shape(a,["name"],["id","orcid","sourceName"]);text(a.name,300,true);fields(a,{id:500,orcid:120,sourceName:300});}
 }
}
function edition(v){
 if(v===null)return;
 shape(v,[],[...Object.keys(editionText),"year","originalYear","url"]);fields(v,editionText);
 for(const k of ["year","originalYear"])if(own(v,k))year(v[k]);
 if(own(v,"url"))url(v.url);
}
function bibliography(v){
 if(v===null)return;
 shape(v,[],[...Object.keys(bibText),"kind","noAuthor","url"]);fields(v,bibText);
 if(own(v,"kind")&&!["","article","book","thesis"].includes(v.kind))invalid();
 if(own(v,"noAuthor")&&typeof v.noAuthor!=="boolean")invalid();
 if(own(v,"url"))url(v.url);
}
export function readNotebookCitationCapture(value,scope){
 validateScope(scope);
 shape(value,["schemaVersion","kind","literal","sourceRef","noteRef","sourceSnapshot","consultedEdition","bibliography","locator"],["noteRevision"]);
 if(value.schemaVersion!==1||value.kind!=="notebookCitation"||scope.scopeKind!=="project")invalid();
 validatePayload("workRef",1,{ref:value.sourceRef},scope);
 validatePayload("noteRef",1,{ref:value.noteRef},scope);
 if(value.sourceRef.kind!=="workProject")invalid();
 if(own(value,"noteRevision")&&(!Number.isSafeInteger(value.noteRevision)||value.noteRevision<1))invalid();
 text(value.literal,24000,true);source(value.sourceSnapshot,value.sourceRef);edition(value.consultedEdition);bibliography(value.bibliography);
 shape(value.locator,["kind","value"]);if(!["page","paragraph","section","other"].includes(value.locator.kind))invalid();text(value.locator.value,120,true);
 const json=JSON.stringify(value);
 if(new TextEncoder().encode(json).length>BLOCK_BYTES)fail("LIMIT","La captura supera 32 KiB; no se recortará la cita.");
 return freeze(JSON.parse(json));
}
function preview(capture,sourceAvailable){
 const note={type:"quote",body:capture.literal,source:capture.sourceSnapshot,edition:capture.consultedEdition,bibliography:capture.bibliography,locator:{type:capture.locator.kind,value:capture.locator.value}};
 const apa=formatApa(note);
 const warnings=[...apa.warnings];
 if(!sourceAvailable)warnings.push("La lectura original ya no está disponible; se conserva su registro histórico.");
 if(!own(capture,"noteRevision"))warnings.push("La nota heredada no registra una revisión numérica.");
 if(!capture.consultedEdition||!Object.values(capture.consultedEdition).some(v=>v!==null&&v!==""))warnings.push("Edición consultada no especificada; no se presume la edición del registro.");
 // The existing formatter can propose a date from the catalog. Keep it
 // explicitly a preview, not proof of the actual consulted edition.
 return freeze({citation:apa.citation,text:apa.text,reference:apa.reference,citationReady:apa.citationReady,referenceReady:apa.referenceReady,warnings});
}
export function prepareNotebookCitation({projection,noteRef}){
 const identity=projection?.identity;
 if(identity?.synthetic!==true||identity.scope?.scopeKind!=="project"||typeof identity.uid!=="string")invalid();
 const evidence=projection.citationEvidence(noteRef);
 if(!evidence)fail("NOT_FOUND","No hay cita literal disponible en esta nota.");
 const scope=identity.scope;
 const capture=readNotebookCitationCapture({schemaVersion:1,kind:"notebookCitation",literal:evidence.literal,
  sourceRef:{kind:"workProject",...scope,id:evidence.source.workId},noteRef:evidence.noteRef,
  ...(evidence.noteRevision===null?{}:{noteRevision:evidence.noteRevision}),
  sourceSnapshot:evidence.source.metadata,consultedEdition:evidence.edition,bibliography:evidence.bibliography,
  locator:{kind:evidence.locator.type,value:evidence.locator.value}},scope);
 return freeze({identity:JSON.parse(JSON.stringify(identity)),capture,sourceAvailable:evidence.sourceAvailable,preview:preview(capture,evidence.sourceAvailable)});
}
// Re-read an independently refreshed projection before committing a user
// decision; changed literal, edition, bibliography, locator, availability,
// revision or owner requires another review. Nothing is persisted here.
export function confirmNotebookCitation({projection,review,confirmed}){
 if(confirmed!==true)fail("INVALID","Confirme explícitamente la captura.");
 if(!review||!equal(review.identity,projection?.identity))fail("CONFLICT","La cuenta o ámbito de la revisión cambió.");
 const current=prepareNotebookCitation({projection,noteRef:review.capture?.noteRef});
 if(!equal(review,current))fail("CONFLICT","La evidencia cambió. Revise nuevamente la cita.");
 return current.capture;
}
