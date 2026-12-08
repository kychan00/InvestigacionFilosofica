import {validBlockId,validateScope,isKnownBlock,isNotebookCitationBlock} from "../domain/block-schema.js";
import {createPageTree} from "../domain/page-tree.js";
import {createBlockDocument} from "../domain/block-document.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const pageFields=["title","parentPageId","rank","status","revision","templateId","kind","icon","favorite","outline"];
const blockFields=["pageId","rank","status","revision","schemaVersion","type","typeVersion","payload"];
const historyFields=["targetType","targetId","pageId","baseRevision","targetRevision","reason","snapshot","createdAt","schemaVersion","operationId"];
const opKinds=new Set(["save","structure","restoreCheckpoint","template"]);
const revision=n=>Number.isSafeInteger(n)&&n>=1;
const plain=v=>v!==null&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
function exact(v,keys){if(!plain(v)||Object.keys(v).length!==keys.length||!keys.every(k=>Object.hasOwn(v,k)))fail("INVALID","Campos físicos incompatibles.");}
const pick=(v,keys)=>Object.fromEntries(keys.map(k=>[k,v[k]]));
const id=v=>{if(!validBlockId(v)||v==="__proto__"||v==="constructor"||v==="prototype"||/^__.*__$/.test(v))fail("INVALID","Identificador físico inválido.");return v;};
function physicalScope(scope){validateScope(scope);if(scope.scopeKind==="project")id(scope.projectId);return scope;}
function timestamp(v){
  // DTO supplied by a future SDK bridge, not an SDK Timestamp or sentinel.
  exact(v,["seconds","nanoseconds"]);
  if(!Number.isSafeInteger(v.seconds)||v.seconds<0||v.seconds>253402300799||!Number.isSafeInteger(v.nanoseconds)||v.nanoseconds<0||v.nanoseconds>=1000000000)fail("INVALID","Marca temporal confirmada inválida.");
  return Object.freeze({seconds:v.seconds,nanoseconds:v.nanoseconds});
}
function times(v){
  const createdAt=timestamp(v.createdAt),updatedAt=timestamp(v.updatedAt);
  if(updatedAt.seconds<createdAt.seconds||updatedAt.seconds===createdAt.seconds&&updatedAt.nanoseconds<createdAt.nanoseconds)fail("INVALID","Cronología inválida.");
  return {createdAt,updatedAt};
}
function version(v){if(v!==1)fail("UNSUPPORTED","Versión física no compatible; conservar documento original para inspección.");}
function counter(v){if(!revision(v))fail("INVALID","Revisión física inválida.");return v;}
function operation(operationId,operationKind){
  if(operationId===null&&operationKind===null)return {lastOperationId:null,lastOperationKind:null};
  id(operationId);if(!opKinds.has(operationKind))fail("INVALID","Clase de operación inválida.");
  return {lastOperationId:operationId,lastOperationKind:operationKind};
}
export function workspaceDocumentPath(uid,scope,collection,documentId){
  id(uid);physicalScope(scope);id(documentId);
  if(!["wsPages","wsBlocks","wsRevisions"].includes(collection))fail("INVALID","Colección no habilitada.");
  const root=scope.scopeKind==="personal"?["users",uid,"workspace","personal"]:["users",uid,"projects",scope.projectId];
  return Object.freeze([...root,collection,documentId]);
}
// Extract only workspace control metadata; never rewrite the legacy Project.
export function decodeWorkspaceRoot(scope,data){
  physicalScope(scope);if(!plain(data))fail("INVALID","Raíz inválida.");
  if(scope.scopeKind==="project"){
    if(data.workspaceVersion!==1)fail("READ_ONLY","Proyecto sin marcador Workspace V1.");
  }else version(data.schemaVersion);
  const allowed=scope.scopeKind==="project"?["active","paused","archived"]:["active","archived","purging"];
  if(!allowed.includes(data.status)||Object.hasOwn(data,"deleting")&&typeof data.deleting!=="boolean"||Object.hasOwn(data,"purging")&&typeof data.purging!=="boolean")fail("INVALID","Ciclo de vida desconocido.");
  if(data.deleting===true||data.purging===true||data.status==="purging")fail("NOT_FOUND","Ámbito no disponible.");
  const markerKeys=["lastTreeOperationId","lastTreePageId"];
  const hasMarkers=markerKeys.some(k=>Object.hasOwn(data,k));
  if(hasMarkers&&!markerKeys.every(k=>Object.hasOwn(data,k)))fail("INVALID","Identidad de árbol incompleta.");
  const markers=hasMarkers?{lastTreeOperationId:id(data.lastTreeOperationId),lastTreePageId:id(data.lastTreePageId)}:{};
  return Object.freeze({treeRevision:counter(data.treeRevision),status:data.status,writable:data.status==="active",...markers});
}
function canonicalPage(p){
  exact(p,["id",...pageFields]);id(p.id);
  if(p.parentPageId!==null){id(p.parentPageId);if(p.parentPageId===p.id)fail("INVALID","Página circular.");}
  // Local field validation without pretending to have loaded the parent.
  const local=createPageTree([{...p,parentPageId:null}]).get(p.id);
  const record=Object.freeze({...local,parentPageId:p.parentPageId});
  if(!equal(record,p))fail("INVALID","Página no canónica.");
  return record;
}
function canonicalBlock(b,scope){
  exact(b,["id",...blockFields]);id(b.id);id(b.pageId);
  version(b.schemaVersion);physicalScope(scope);
  return createBlockDocument({pageId:b.pageId,scope,initial:[b]}).snapshot()[0];
}
const pageStructureKeys=["lastStructureOperationId","lastStructureBlockId"];
function structureMetadata(data){
  if(!pageStructureKeys.some(k=>Object.hasOwn(data,k)))return {};
  if(!pageStructureKeys.every(k=>Object.hasOwn(data,k)))fail("INVALID","Identidad estructural incompleta.");
  return {lastStructureOperationId:id(data.lastStructureOperationId),lastStructureBlockId:id(data.lastStructureBlockId)};
}
export function decodePageRecord(documentId,data){
  id(documentId);if(!plain(data))fail("INVALID","Página física inválida.");version(data.schemaVersion);
  const markers=structureMetadata(data);
  exact(data,[...pageFields,"schemaVersion","structureRevision","createdAt","updatedAt",...Object.keys(markers)]);
  const record=canonicalPage({id:documentId,...pick(data,pageFields)});
  return Object.freeze({record,metadata:Object.freeze({schemaVersion:1,structureRevision:counter(data.structureRevision),...markers,...times(data)})});
}
export function encodePageRecord(record,metadata){
  const p=canonicalPage(record),markers=structureMetadata(metadata);exact(metadata,["schemaVersion","structureRevision","createdAt","updatedAt",...Object.keys(markers)]);version(metadata.schemaVersion);
  return Object.freeze({...pick(p,pageFields),schemaVersion:1,structureRevision:counter(metadata.structureRevision),...markers,...times(metadata)});
}
// A complete tree is validated separately; a single decoded page is not proof
// of hierarchy integrity or visibility. Partial reads must remain read-only.
export function validateCompletePageTree(decoded){
  if(!Array.isArray(decoded)||decoded.length>500)fail("LIMIT","Inventario de páginas no compatible.");
  return createPageTree(decoded.map(x=>x.record));
}
export function decodeBlockRecord(documentId,data,scope){
  id(documentId);if(!plain(data))fail("INVALID","Bloque físico inválido.");version(data.schemaVersion);
  exact(data,[...blockFields,"lastOperationId","lastOperationKind","createdAt","updatedAt"]);
  const record=canonicalBlock({id:documentId,...pick(data,blockFields)},scope);
  return Object.freeze({record,metadata:Object.freeze({...operation(data.lastOperationId,data.lastOperationKind),...times(data)}),readOnly:!isKnownBlock(record)});
}
export function encodeBlockRecord(record,metadata,scope){
  const b=canonicalBlock(record,scope);
  if(!isKnownBlock(b))fail("READ_ONLY","No serializar escritura de versión desconocida.");
  exact(metadata,["lastOperationId","lastOperationKind","createdAt","updatedAt"]);
  return Object.freeze({...pick(b,blockFields),...operation(metadata.lastOperationId,metadata.lastOperationKind),...times(metadata)});
}
const reasons=new Set(["archive","restore","split","join","convertSlash","restoreCheckpoint","named"]);
function checkpoint(documentId,data,scope){
  id(documentId);if(!plain(data))fail("INVALID","Revisión física inválida.");version(data.schemaVersion);
  const imported=Object.hasOwn(data,"importedArchive");
  const extra=[...(data.reason==="named"?["label"]:data.reason==="restoreCheckpoint"?["sourceCheckpointId"]:[]),...(imported?["importedArchive"]:[])];
  exact(data,[...historyFields,...extra]);
  if(imported){
    if(scope.scopeKind!=="project"||data.importedArchive!==true||data.operationId!==null||data.reason==="restoreCheckpoint"&&data.sourceCheckpointId!==null)fail("INVALID","Procedencia importada incompatible.");
  }else{
    if(data.reason==="restoreCheckpoint"&&id(data.sourceCheckpointId)===documentId)fail("INVALID","Una restauración no puede referirse a sí misma.");
    id(data.operationId);
  }
  id(data.targetId);id(data.pageId);
  if(data.targetType!=="block"||!reasons.has(data.reason)||!revision(data.baseRevision)||!revision(data.targetRevision))fail("INVALID","Checkpoint incompatible.");
  if(data.reason==="named"){
    if(data.targetRevision!==data.baseRevision||typeof data.label!=="string"||!data.label.trim()||data.label!==data.label.trim()||data.label.length>120||/[\u0000-\u001f\u007f]/u.test(data.label))fail("INVALID","Versión nombrada inválida.");
  }else if(data.targetRevision!==data.baseRevision+1)fail("INVALID","Revisión histórica inválida.");
  const snapshot=canonicalBlock(data.snapshot,scope);
  if(snapshot.id!==data.targetId||snapshot.pageId!==data.pageId||snapshot.revision!==data.baseRevision)fail("INVALID","Snapshot de otro bloque o revisión.");
  const createdAt=timestamp(data.createdAt);
  return Object.freeze({...pick(data,[...historyFields,...extra]),snapshot,createdAt});
}
export function decodeCheckpointRecord(documentId,data,scope){
  const h=checkpoint(documentId,data,scope);
  const record=Object.freeze({id:documentId,blockId:h.targetId,pageId:h.pageId,baseRevision:h.baseRevision,targetRevision:h.targetRevision,reason:h.reason,
    ...(h.reason==="named"?{label:h.label}:{}),snapshot:h.snapshot,createdAt:h.createdAt.seconds*1000+Math.floor(h.createdAt.nanoseconds/1000000)});
  return Object.freeze({record,metadata:Object.freeze({schemaVersion:1,operationId:h.operationId,createdAt:h.createdAt,...(h.reason==="restoreCheckpoint"?{sourceCheckpointId:h.sourceCheckpointId}:{}),...(h.importedArchive?{importedArchive:true}:{})}),readOnly:!isKnownBlock(h.snapshot)});
}
export function encodeCheckpointRecord(record,metadata,scope){
  exact(record,["id","blockId","pageId","baseRevision","targetRevision","reason","snapshot","createdAt",...(record.reason==="named"?["label"]:[])]);
  exact(metadata,["schemaVersion","operationId","createdAt",...(record.reason==="restoreCheckpoint"?["sourceCheckpointId"]:[])]);version(metadata.schemaVersion);
  const createdAt=timestamp(metadata.createdAt);
  if(record.createdAt!==createdAt.seconds*1000+Math.floor(createdAt.nanoseconds/1000000))fail("INVALID","Fecha histórica incompatible.");
  const data={schemaVersion:1,targetType:"block",targetId:record.blockId,pageId:record.pageId,baseRevision:record.baseRevision,targetRevision:record.targetRevision,reason:record.reason,snapshot:record.snapshot,createdAt,operationId:metadata.operationId,...(record.reason==="named"?{label:record.label}:{}),...(record.reason==="restoreCheckpoint"?{sourceCheckpointId:metadata.sourceCheckpointId}:{})};
  const checked=checkpoint(record.id,data,scope);
  if(!isKnownBlock(checked.snapshot))fail("READ_ONLY","Checkpoint de versión desconocida.");
  return checked;
}

// Archive-only codecs for create-only trusted import into a fresh project.
// Ordinary mutation encoders above still reject V2 and missing provenance.
function importableBlock(record,scope){
  if(scope.scopeKind!=="project")fail("INVALID","Importación física de proyecto requerida.");
  const b=canonicalBlock(record,scope);
  if(!isKnownBlock(b)&&!isNotebookCitationBlock(b))fail("READ_ONLY","Versión de archivo no compatible.");
  if(!equal(b,record))fail("INVALID","Bloque importado no canónico.");
  return b;
}
export function encodeImportedBlockRecord(record,metadata,scope){
  const b=importableBlock(record,scope);
  exact(metadata,["createdAt","updatedAt"]);
  return Object.freeze({...pick(b,blockFields),lastOperationId:null,lastOperationKind:null,...times(metadata)});
}
export function encodeImportedCheckpointRecord(record,scope){
  exact(record,["id","blockId","pageId","baseRevision","targetRevision","reason","snapshot","createdAt",...(record.reason==="named"?["label"]:[])]);
  importableBlock(record.snapshot,scope);
  if(!Number.isSafeInteger(record.createdAt)||record.createdAt<0)fail("INVALID","Fecha de archivo incompatible.");
  const createdAt=timestamp({seconds:Math.floor(record.createdAt/1000),nanoseconds:(record.createdAt%1000)*1000000});
  // Null explicitly means the V2 portable format does not carry operational
  // provenance. No invented source checkpoint or replayable operation ID.
  return checkpoint(record.id,{schemaVersion:1,targetType:"block",targetId:record.blockId,pageId:record.pageId,
    baseRevision:record.baseRevision,targetRevision:record.targetRevision,reason:record.reason,snapshot:record.snapshot,
    createdAt,operationId:null,importedArchive:true,...(record.reason==="named"?{label:record.label}:{}),
    ...(record.reason==="restoreCheckpoint"?{sourceCheckpointId:null}:{})},scope);
}
