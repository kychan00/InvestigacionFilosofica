import {validateOrganizationArchive} from "./research-organization.js";
import {decodeWorkspaceBackup,BACKUP_MAX_BYTES} from "./workspace-backup.js";
import {createNotebookProjection} from "./notebook-projection.js";
import {validateReadingState} from "./reading-plan.js";
import {captureNoteSource,normalizeNoteInput,NOTE_SCHEMA_VERSION} from "../../research-notes-model.js";
import {normalizeRelation,MAX_LINKS_PER_NOTE} from "../../research-notes-atlas-model.js";
import {boardPosition} from "../../research-notes-board-model.js";
import {createSyntheticReadingBibliography} from "./reading-bibliography.js";
import {privateReadingBibliographyFields} from "./reading-bibliography-core.js";
import {validateScope,validBlockId} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

// Project-only candidate archive. V1 workspace document remains unchanged.
// This envelope is for inspection/export, NOT an import command or authority.
const FORMAT="investigacion-filosofica.project",MAX=BACKUP_MAX_BYTES;
const exclusions=["unreferenced-account-library","account-settings","binary-attachments","operational-authority","unsupported-legacy-metadata","uncommitted-form-input"];
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,keys)=>plain(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const invalid=()=>fail("INVALID","Archivo de proyecto incompatible.");
const size=v=>new TextEncoder().encode(v).length;
function inspectJson(root){
 let n=0;const stack=[[root,0]];
 while(stack.length){const [v,d]=stack.pop();if(++n>2000000||d>40)fail("LIMIT","Archivo demasiado complejo.");
  if(v&&typeof v==="object")for(const k of Object.keys(v)){if(["__proto__","constructor","prototype"].includes(k))invalid();stack.push([v[k],d+1]);}
 }
}
function array(v,max){if(!Array.isArray(v)||v.length>max)invalid();return v;}
function unique(rows,key){const seen=new Set();for(const row of rows){const id=key(row);if(seen.has(id))invalid();seen.add(id);}return seen;}
function integer(v,min=0){return Number.isSafeInteger(v)&&v>=min;}
function validId(v){return validBlockId(v)&&!/^__.*__$/.test(v)&&!["constructor","prototype"].includes(v);}
function assertIdentity(value,identity){if(!equal(value?.identity,identity))fail("READ_ONLY","El ámbito del archivo cambió.");}
function checkedWorkspace(data,scope){
 const w=decodeWorkspaceBackup(JSON.stringify(data));
 if(!equal(w.data.scope,scope))fail("INVALID","Documento de otro proyecto.");
 return w;
}
function readHistory(register,kinds){
 return kinds.flatMap(kind=>register.list(kind).map(r=>({kind,id:r.id,revisions:register.history(kind,r.id)})));
}
function refsIn(workspace,academic){
 const ids=new Set();
 function add(ref){if(exact(ref,["kind","scopeKind","id"])&&ref.kind==="workLibrary"&&ref.scopeKind==="library"&&validId(ref.id))ids.add(ref.id);}
 function block(b){
  if(b.type==="workRef"&&b.typeVersion===1)add(b.payload.ref);
  if(b.type==="citationRef"&&b.typeVersion===1)add(b.payload.sourceRef);
 }
 for(const d of workspace.confirmed.documents)for(const b of d.blocks)block(b);
 for(const h of workspace.confirmed.checkpoints)block(h.snapshot);
 for(const h of academic.concepts)if(h.kind==="concept")for(const r of h.revisions)for(const d of Array.isArray(r.data.definitions)?r.data.definitions:[])add(d?.sourceRef);
 for(const h of academic.arguments)for(const r of h.revisions){
  for(const ref of Array.isArray(r.data.evidenceRefs)?r.data.evidenceRefs:[])add(ref);
  for(const link of Array.isArray(r.data.links)?r.data.links:[])for(const ref of Array.isArray(link?.evidenceRefs)?link.evidenceRefs:[])add(ref);
 }
 return ids;
}
function checkedSource(s){
 const keys=["workId","sourceRecordId","title","authors","year","type","journal","doi","url","volume","issue","publicationPages","publisher","institution","thesisType","editionLabel","originalYear","translator"];
 if(!exact(s,keys)||!validId(s.workId)||!Array.isArray(s.authors)||s.authors.length>40||s.authors.some(a=>!exact(a,["name","id","orcid","sourceName"])))invalid();
 const canonical=captureNoteSource({...s,id:s.workId,pages:s.publicationPages,referenceUrl:s.url});
 if(!equal(s,canonical))invalid();return canonical;
}
function canonicalWork(raw){
 // Only the intellectual source snapshot supported by the current notebook
 // contract. No owner/account metadata, Firestore timestamps or epochs.
 return {id:raw.id,source:captureNoteSource(raw)};
}
function canonicalNote(raw){
 if(raw.schemaVersion!==NOTE_SCHEMA_VERSION)invalid();
 const fields=normalizeNoteInput(raw);
 for(const k of Object.keys(fields))if(!equal(raw[k],fields[k]))invalid();
 const revision=raw.revision??null;
 if(revision!==null&&!integer(revision,1))invalid();
 return {id:raw.id,schemaVersion:NOTE_SCHEMA_VERSION,source:checkedSource(raw.source),...fields,revision};
}
export function captureProjectArchive({uid,scope,project,snapshot,readProjection,workspaceText,protocol,concepts,arguments:argumentRegister,readingPlan,bibliography,graph,organization=null}){
 const owner={...validateScope(scope)},identity={uid,scope:owner,synthetic:true};
 if(owner.scopeKind!=="project"||!validId(uid)||snapshot?.synthetic!==true||snapshot.uid!==uid||snapshot.projectId!==owner.projectId||typeof readProjection!=="function")fail("READ_ONLY","Proyecto sintético requerido.");
 const p=readProjection();for(const item of [p,protocol,concepts,argumentRegister,readingPlan,bibliography,graph])assertIdentity(item,identity);
 const source=createNotebookProjection({uid,scope:owner,snapshot});
 if(source.issues().length||p.issues().length)fail("INVALID","Hay registros del cuaderno no compatibles; no se recortará el archivo.");
 for(const type of ["workRef","noteRef"]){
  if(!equal(source.entries(type),p.entries(type)))fail("CONFLICT","Inventario de cuaderno distinto.");
  for(const e of p.entries(type))if(!equal(source.resolve(e.payload.ref),p.resolve(e.payload.ref)))fail("CONFLICT","El cuaderno cambió.");
 }
 const w=checkedWorkspace(decodeWorkspaceBackup(workspaceText).data,owner);
 const academic={protocol:protocol.history(),concepts:readHistory(concepts,["concept","problem"]),arguments:readHistory(argumentRegister,["position","argument"])};
 const graphState=graph.exportState();
 // No computed suggestions, projected edges or auto-generated coordinates.
 // Accepted suggestions already live in noteLinks; authored academic links
 // remain exclusively inside their source revisions.
 const libraryIds=refsIn(w.data,academic);
 const readings=readingPlan.list().map(r=>({id:r.ref.id,revision:r.revision,state:r.state}));
 const observedBibliography=createSyntheticReadingBibliography({uid,scope:owner,snapshot});
 try{
  if(bibliography.issues().length||observedBibliography.issues().length)fail("INVALID","Hay fichas bibliográficas incompatibles; revise antes de exportar.");
  if(!equal(bibliography.list(),observedBibliography.list()))fail("CONFLICT","La bibliografía no corresponde al snapshot capturado.");
 }finally{observedBibliography.close();}
 const bibliographies=bibliography.list().filter(r=>r.privateStatus==="available").map(r=>({id:r.ref.id,...r.privateRecord.fields}));
 const library=array(snapshot.library,2000).filter(r=>libraryIds.has(r.id)).map(canonicalWork);
 const works=array(snapshot.works,2000).map(canonicalWork),notes=array(snapshot.notes,2000).map(canonicalNote);
 if(organization!==null)assertIdentity(organization,identity);
 const organizationState=organization===null?null:validateOrganizationArchive(organization.exportState());
 const data={format:FORMAT,schemaVersion:organizationState===null?1:2,scope:owner,exclusions,project:{researchQuestion:protocol.question(project)},workspace:w.data,notebook:{library,works,notes,bibliographies,readings},academic,graph:graphState,...(organizationState===null?{}:{organization:organizationState})};
 const text=JSON.stringify(data,null,2);
 return {text,summary:decodeProjectArchive(text).summary};
}
// Inspection validation is intentionally not restoration validation. No
// repository mutation, user identity, automatic replay or title matching.
export function decodeProjectArchive(text){
 if(typeof text!=="string"||text.length>MAX||size(text)>MAX)fail("LIMIT","Archivo de proyecto supera 20 MiB.");
 let d;try{d=JSON.parse(text);}catch{invalid();}inspectJson(d);
 if(d?.format!==FORMAT||![1,2].includes(d?.schemaVersion))fail("UNSUPPORTED","Versión de archivo de proyecto no compatible.");
 if(!exact(d,["format","schemaVersion","scope","exclusions","project","workspace","notebook","academic","graph",...(d.schemaVersion===2?["organization"]:[])]))invalid();
 const organization=d.schemaVersion===2?validateOrganizationArchive(d.organization):null;
 const scope=validateScope(d.scope);
 if(scope.scopeKind!=="project"||!equal(d.exclusions,exclusions)||!exact(d.project,["researchQuestion"])||
 !(d.project.researchQuestion===null||typeof d.project.researchQuestion==="string"&&d.project.researchQuestion.length<=1200))invalid();
 const w=checkedWorkspace(d.workspace,scope),n=d.notebook,a=d.academic,g=d.graph;
 if(!exact(n,["library","works","notes","bibliographies","readings"])||!exact(a,["protocol","concepts","arguments"])||!exact(g,["revision","noteLinks","noteBoards"])||!integer(g.revision))invalid();
 for(const rows of [n.library,n.works,n.notes,n.bibliographies,n.readings]){array(rows,2000);unique(rows,r=>{if(!validId(r?.id))invalid();return r.id;});}
 const workIds=new Set(n.works.map(r=>r.id)),noteIds=new Set(n.notes.map(r=>r.id));
 for(const r of [...n.library,...n.works])if(!exact(r,["id","source"])||!plain(r.source)||r.source.workId!==r.id||!equal(r.source,checkedSource(r.source)))invalid();
 for(const r of n.notes){
  if(!exact(r,["id","schemaVersion","source","type","title","body","locator","edition","bibliography","tags","pinned","includeInAtlas","revision"])||!plain(r.source)||!validId(r.source.workId)||typeof r.source.title!=="string"||!equal(r,canonicalNote(r)))invalid();
 }
 for(const r of n.readings)if(!exact(r,["id","revision","state"])||!workIds.has(r.id)||!integer(r.revision)||!equal(r.state,validateReadingState(r.state)))invalid();
 if(n.readings.length!==workIds.size)invalid();
 for(const r of n.bibliographies)if(!exact(r,["id","edition","bibliography"])||!workIds.has(r.id)||!plain(r.edition)||!plain(r.bibliography)||!equal({edition:r.edition,bibliography:r.bibliography},privateReadingBibliographyFields(r)))invalid();
 const histories=array(a.protocol,50);
 if(!histories.length||histories.some((r,i)=>!exact(r,["revision","state"])||r.revision!==i||!plain(r.state)))invalid();
 for(const [rows,kinds] of [[a.concepts,["concept","problem"]],[a.arguments,["position","argument"]]]){
  array(rows,200);unique(rows,r=>{if(!exact(r,["kind","id","revisions"])||!kinds.includes(r.kind)||!validId(r.id))invalid();return r.kind+":"+r.id;});
  for(const r of rows){array(r.revisions,30);if(!r.revisions.length||r.revisions.some((v,i)=>!exact(v,["id","kind","schemaVersion","revision","data"])||v.kind!==r.kind||v.id!==r.id||v.schemaVersion!==1||v.revision!==i+1||!plain(v.data)))invalid();}
 }
 const degree=new Map();
 array(g.noteLinks,30000);unique(g.noteLinks,l=>{
  if(!exact(l,l?.origin==="suggested"?["id","fromId","toId","type","description","origin","suggestion"]:["id","fromId","toId","type","description","origin"]))invalid();
  const base=normalizeRelation(l);
  if(!equal(base,{id:l.id,fromId:l.fromId,toId:l.toId,type:l.type,description:l.description})||!noteIds.has(l.fromId)||!noteIds.has(l.toId)||!["manual","suggested"].includes(l.origin))invalid();
  if(l.origin==="suggested"&&(l.type!=="affinity"||!exact(l.suggestion,["score","terms"])||typeof l.suggestion.score!=="number"||l.suggestion.score<0||l.suggestion.score>1||!Array.isArray(l.suggestion.terms)||l.suggestion.terms.length<2||l.suggestion.terms.length>4||l.suggestion.terms.some(t=>typeof t!=="string")))invalid();
  for(const id of [l.fromId,l.toId]){degree.set(id,(degree.get(id)??0)+1);if(degree.get(id)>MAX_LINKS_PER_NOTE)invalid();}
  return l.id;
 });
 array(g.noteBoards,2000);unique(g.noteBoards,r=>{if(!exact(r,["id","position"])||!noteIds.has(r.id)||!equal(r.position,boardPosition(r.position)))invalid();return r.id;});
 const libraryIds=refsIn(d.workspace,a);
 if(n.library.some(r=>!libraryIds.has(r.id)))invalid();
 return freeze({data:d,summary:{...w.summary,restorable:false,workspaceSchemaRestorable:w.summary.archiveRestorable,library:n.library.length,works:n.works.length,notes:n.notes.length,bibliographies:n.bibliographies.length,concepts:a.concepts.length,arguments:a.arguments.length,noteLinks:g.noteLinks.length,noteBoards:g.noteBoards.length,...(organization?{tasks:organization.tasks.length,journalEntries:organization.journal.length}:{}),requiresImportValidation:true}});
}
