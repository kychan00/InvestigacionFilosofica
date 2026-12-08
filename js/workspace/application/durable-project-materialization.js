import {prepareDurableProjectRestore} from "./durable-project-restore.js";
import {capturePersistedProjectArchive,ARCHIVE_COLLECTION_LIMITS} from "./durable-project-archive.js";
import {decodeProjectArchive} from "./project-archive.js";
import {encodePageRecord,encodeImportedBlockRecord,encodeImportedCheckpointRecord,workspaceDocumentPath} from "./firestore-record-codec.js";
import {academicRecordPath,ACADEMIC_MAX_DOCUMENTS} from "./academic-persistence.js";
import {protocolPersistencePath} from "./protocol-persistence.js";
import {planImportedOrganizationBaseline} from "./organization-persistence.js";
import {readingEnrollmentFields} from "./reading-persistence-contract.js";
import {normalizeRelation} from "../../research-notes-atlas-model.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

export const RESTORE_MAX_WRITES=400,RESTORE_MAX_JSON_BYTES=4*1024*1024;
const bytes=v=>new TextEncoder().encode(JSON.stringify(v)).length;
const exact=(v,k)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===k.length&&k.every(x=>Object.hasOwn(v,x));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
// Order of physical collection queries is not the semantic order of sets.
// Keep nested histories, task order, journal, and block ranks untouched.
function comparable(d){
 const r=structuredClone(d),sort=(rows,key=r=>r.id)=>rows.sort((a,b)=>{const x=key(a),y=key(b);return x<y?-1:x>y?1:0;});
 const w=r.workspace.confirmed;
 sort(w.pages);sort(w.documents,d=>d.pageId);sort(w.checkpoints);
 for(const d of w.documents)sort(d.blocks,b=>String(b.rank).padStart(20,"0")+":"+b.id);
 for(const k of ["library","works","notes","bibliographies","readings"])sort(r.notebook[k]);
 for(const k of ["concepts","arguments"])sort(r.academic[k],h=>h.kind+":"+h.id);
 for(const k of ["noteLinks","noteBoards"])sort(r.graph[k]);
 return r;
}
export function equalRestoredArchives(left,right){return equal(comparable(decodeProjectArchive(left).data),comparable(decodeProjectArchive(right).data));}
function work(row){const {source:s,id}=row;return {...s,id,pages:s.publicationPages,referenceUrl:s.url};}
// Recompile from the original archive, not a caller-supplied write plan.
// No SDK or authority: a trusted adapter must verify account, destination
// absence, descendant inventory, collisions, fences and atomic commit.
export function planDurableProjectMaterialization({text,actor,targetScope,allocateId,activationId,title,importedAt}){
 if(!exact(importedAt,["seconds","nanoseconds"])||!Number.isSafeInteger(importedAt.seconds)||importedAt.seconds<0||importedAt.seconds>253402300799||!Number.isSafeInteger(importedAt.nanoseconds)||importedAt.nanoseconds<0||importedAt.nanoseconds>=1000000000)fail("INVALID","Fecha de importación incompatible.");
 if(typeof title!=="string"||!title.trim()||title!==title.trim()||title.length>240)fail("INVALID","Título de destino requerido.");
 const prepared=prepareDurableProjectRestore({text,actor,targetScope,allocateId}),{data:d}=decodeProjectArchive(prepared.targetArchive),scope=d.scope,uid=actor.uid;
 if(prepared.physicalBlockers.length)fail("UNSUPPORTED","Archivo no materializable.");
 const root=workspaceDocumentPath(uid,scope,"wsPages",activationId).slice(0,-2),request={scope,expectedActivationId:activationId};
 const rootData={title,description:"",researchQuestion:d.project.researchQuestion,area:"",keywords:[],color:"#0f62fe",accentColor:"#8a3ffc",status:"paused",workspaceVersion:1,workspaceActivationId:activationId,workspaceActivatedAt:importedAt,treeRevision:d.workspace.confirmed.treeRevision,createdAt:importedAt,updatedAt:importedAt};
 const writes=[],seen=new Set();let totalBytes=0;
 function create(path,fields){
  const k=JSON.stringify(path);if(seen.has(k))fail("INVALID","Identidad física duplicada.");seen.add(k);
  const size=bytes({path,fields});totalBytes+=size;
  if(size>256*1024||totalBytes>RESTORE_MAX_JSON_BYTES||writes.length>=RESTORE_MAX_WRITES)fail("LIMIT","Restauración excede el presupuesto atómico del laboratorio.");
  writes.push({method:"create",path,fields});
 }
 const workspace={wsPages:[],wsBlocks:[],wsRevisions:[]},protocol=[],academic=[],organization=[];
 const notebook={library:[],works:[],notes:[]},graph={complete:true,noteLinks:[],noteBoards:[]},bibliographies=[];
 function stage(collection,id,data,rows){create([...root,collection,id],data);rows.push({id,data});}
 const w=d.workspace.confirmed;
 for(const page of w.pages){
  const doc=w.documents.find(r=>r.pageId===page.id);
  stage("wsPages",page.id,encodePageRecord(page,{schemaVersion:1,structureRevision:doc.structureRevision,createdAt:importedAt,updatedAt:importedAt}),workspace.wsPages);
  for(const b of doc.blocks)stage("wsBlocks",b.id,encodeImportedBlockRecord(b,{createdAt:importedAt,updatedAt:importedAt},scope),workspace.wsBlocks);
 }
 for(const h of w.checkpoints)stage("wsRevisions",h.id,encodeImportedCheckpointRecord(h,scope),workspace.wsRevisions);
 for(const [name,limit] of Object.entries(ARCHIVE_COLLECTION_LIMITS))if(workspace[name].length>limit)fail("LIMIT","Inventario de documentos excedido.");
 const history=d.academic.protocol;
 // Current durable protocol starts with free, empty revision zero. Reject
 // other initial templates rather than silently rewrite the archive.
 if(history[0].state.templateId!=="free")fail("UNSUPPORTED","Protocolo inicial no compatible con persistencia actual.");
 if(history.length>1){
  for(const row of history)stage("wsProtocol","r"+row.revision,{schemaVersion:1,...row,operationId:null,...(row.revision?{importedArchive:true}:{}),createdAt:importedAt},protocol);
  stage("wsProtocol","head",{schemaVersion:1,activationId,revision:history.at(-1).revision,updatedAt:importedAt},protocol);
 }
 for(const h of [...d.academic.concepts,...d.academic.arguments]){
  for(const r of h.revisions){
   const path=academicRecordPath(uid,scope,h.kind,h.id,r.revision),fields={...r,activationId,recordType:"revision",operationId:null,importedArchive:true,createdAt:importedAt};
   create(path,fields);academic.push({collection:path.at(-2),id:path.at(-1),data:fields});
  }
  const path=academicRecordPath(uid,scope,h.kind,h.id,"head"),fields={schemaVersion:1,activationId,recordType:"head",kind:h.kind,id:h.id,revision:h.revisions.length,updatedAt:importedAt};
  create(path,fields);academic.push({collection:path.at(-2),id:path.at(-1),data:fields});
 }
 if(academic.length>ACADEMIC_MAX_DOCUMENTS)fail("LIMIT","Inventario académico excedido.");
 for(const x of planImportedOrganizationBaseline({actor,request,state:d.organization}).writes){
  const fields={...x.fields,...Object.fromEntries(x.serverTimestampFields.map(k=>[k,importedAt]))};
  create(x.path,fields);organization.push({collection:x.path.at(-2),id:x.path.at(-1),data:fields});
 }
 if([d.notebook.library,d.notebook.works,d.notebook.notes].some(r=>r.length>200))fail("LIMIT","Inventario de fuentes excedido.");
 for(const row of d.notebook.library){const {id,...fields}=work(row);create(["users",uid,"library",id],fields);notebook.library.push({id,...fields});}
 const readingById=new Map(d.notebook.readings.map(r=>[r.id,r]));
 const biblioById=new Map(d.notebook.bibliographies.map(r=>[r.id,r]));
 for(const row of d.notebook.works){
  const {id,...fields}=work(row),reading=readingById.get(id);
  // Fresh activation-bound epoch, no imported assignment authority.
  if(reading.revision)fields.wsReading={...readingEnrollmentFields("restore-"+activationId.slice(0,110)+"-epoch"),revision:reading.revision,state:reading.state,updatedAt:importedAt};
  create([...root,"works",id],fields);notebook.works.push({id,...fields});
  const b=biblioById.get(id);
  if(b){const {id,...fields}=b;create(["users",uid,"workBibliographies",id],{...fields,updatedAt:importedAt});bibliographies.push({id,exists:true,record:{id,...fields,updatedAt:importedAt}});}
  else bibliographies.push({id,exists:false,record:null});
 }
 const indices=new Map(d.notebook.notes.map(r=>[r.id,[]]));
 for(const row of d.graph.noteLinks){
  if(row.origin!=="manual")fail("UNSUPPORTED","Origen gráfico no representable por el almacén durable.");
  const link=normalizeRelation(row);for(const id of [link.fromId,link.toId])indices.get(id).push(link.id);
  stage("noteLinks",link.id,{...link,createdAt:importedAt,updatedAt:importedAt},graph.noteLinks);
 }
 for(const row of d.graph.noteBoards)stage("noteBoards",row.id,{...row.position,updatedAt:importedAt},graph.noteBoards);
 for(const row of d.notebook.notes){
  const {id,...fields}=row;
  create([...root,"notes",id],{...fields,linkIds:indices.get(id),createdAt:importedAt,updatedAt:importedAt});
  notebook.notes.push({id,...fields,linkIds:indices.get(id),createdAt:importedAt,updatedAt:importedAt});
 }
 // Before emitting a single candidate write, run the existing durable
 // readers over the physical representation and compare academic content.
 const recaptured=capturePersistedProjectArchive({actor,request,observation:{account:{},accountFence:null,scopeFence:null,root:rootData,complete:true,workspace,protocol,academic,organization,notebook,graph,bibliographies}});
 if(!equal(comparable(d),comparable(decodeProjectArchive(recaptured.text).data)))fail("INVALID","La materialización no conserva el archivo remapeado.");
 create(root,rootData);
 return freeze({protocol:"durable-project-materialization-v1",authorized:false,scope,activationId,targetArchive:prepared.targetArchive,
  checkpointProvenanceUnavailable:prepared.checkpointProvenanceUnavailable,unavailableReferences:prepared.unavailableReferences,unavailableNoteRevisions:prepared.unavailableNoteRevisions,idMap:prepared.idMap,
  writes,estimatedJsonBytes:totalBytes});
}
