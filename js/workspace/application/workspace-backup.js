import {createPageTree} from "../domain/page-tree.js";
import {createBlockDocument} from "../domain/block-document.js";
import {validBlockId,validateScope,validatePayload,isKnownBlock,isNotebookCitationBlock} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail,validateBlockSave} from "./workspace-repository-contract.js";
import {validatePageTreeOperation} from "./page-tree-operation.js";
import {validateStructuralOperation} from "./structural-operation.js";
import {validateNamedCheckpoint,validateRestoreCheckpoint} from "./block-checkpoint.js";

export const BACKUP_MAX_BYTES=20*1024*1024;
const format="investigacion-filosofica.workspace";
const exclusions=["legacy-library","legacy-notes","legacy-project-metadata","legacy-relations","binary-attachments","account-settings"];
const pageKeys=["id","title","parentPageId","rank","status","revision","templateId","kind","icon","favorite","outline"];
const blockKeys=["id","pageId","rank","status","revision","schemaVersion","type","typeVersion","payload"];
const checkpointKeys=["id","blockId","pageId","baseRevision","targetRevision","reason","snapshot","createdAt"];
const revision=n=>Number.isSafeInteger(n)&&n>=1;
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const requireShape=(v,keys)=>{if(!shape(v,keys))fail("INVALID","Campos de respaldo no soportados.");};
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const validators={mutateStructure:validateStructuralOperation,mutateTree:validatePageTreeOperation,createCheckpoint:validateNamedCheckpoint,restoreCheckpoint:validateRestoreCheckpoint};
function inspectJson(root){
  const stack=[[root,0]];let count=0;
  while(stack.length){
    const [v,depth]=stack.pop();
    if(++count>2000000||depth>32)fail("LIMIT","Respaldo demasiado complejo.");
    if(v&&typeof v==="object")for(const k of Object.keys(v)){
      if(["__proto__","prototype","constructor"].includes(k))fail("INVALID","Clave JSON no permitida.");
      stack.push([v[k],depth+1]);
    }
  }
}
function canonicalBlock(b,scope,pageId){
  requireShape(b,blockKeys);
  // Reuse canonical record validation, including unknown-type read-only handling.
  return createBlockDocument({pageId,scope,initial:[b]}).snapshot()[0];
}
function checkBackup(data){
  requireShape(data,["format","schemaVersion","scope","exclusions","confirmed","pending","uncertain"]);
  if(data.format!==format||data.schemaVersion!==1)fail("UNSUPPORTED","Formato o versión de respaldo no compatible.");
  if(!equal(data.exclusions,exclusions))fail("INVALID","Alcance de respaldo no reconocido.");
  const scope=validateScope(data.scope),c=data.confirmed;
  requireShape(c,["treeRevision","pages","documents","checkpoints"]);
  if(!revision(c.treeRevision)||!Array.isArray(c.pages)||c.pages.length>500||!Array.isArray(c.documents)||c.documents.length!==c.pages.length||!Array.isArray(c.checkpoints))fail("INVALID","Inventario confirmado inválido.");
  for(const p of c.pages)requireShape(p,pageKeys);
  const tree=createPageTree(c.pages);
  if(c.pages.some(p=>!equal(p,tree.get(p.id))))fail("INVALID","Metadatos de página no canónicos.");
  const pages=new Set(c.pages.map(p=>p.id)),seenPages=new Set(),blocks=new Map(),unknown=[],unsupported=[];
  for(const d of c.documents){
    requireShape(d,["pageId","structureRevision","blocks"]);
    if(!pages.has(d.pageId)||seenPages.has(d.pageId)||!revision(d.structureRevision)||!Array.isArray(d.blocks)||d.blocks.length>500)fail("INVALID","Documento inválido o duplicado.");
    seenPages.add(d.pageId);
    for(const b of d.blocks){
      const checked=canonicalBlock(b,scope,d.pageId);
      if(blocks.has(b.id)||!equal(checked,b))fail("INVALID","Bloque duplicado o no canónico.");
      blocks.set(b.id,b);
      if(!isKnownBlock(b)){unknown.push(b.id);if(!isNotebookCitationBlock(b))unsupported.push(b.id);}
    }
  }
  const checkpointIds=new Set();
  for(const h of c.checkpoints){
    requireShape(h,h?.reason==="named"?[...checkpointKeys,"label"]:checkpointKeys);
    const b=blocks.get(h.blockId);
    if(typeof h.id!=="string"||!h.id||h.id.length>512||checkpointIds.has(h.id)||!b||b.pageId!==h.pageId||!revision(h.baseRevision)||!revision(h.targetRevision)||h.targetRevision>b.revision||!Number.isSafeInteger(h.createdAt)||h.createdAt<0)fail("INVALID","Checkpoint inválido.");
    if(h.reason==="named"){
      if(h.targetRevision!==h.baseRevision||typeof h.label!=="string"||!h.label.trim()||h.label!==h.label.trim()||h.label.length>120||/[\u0000-\u001f\u007f]/u.test(h.label))fail("INVALID","Versión nombrada inválida.");
    }else if(!["archive","restore","split","join","convertSlash","restoreCheckpoint"].includes(h.reason)||h.targetRevision!==h.baseRevision+1)fail("INVALID","Revisión histórica inválida.");
    const historical=canonicalBlock(h.snapshot,scope,h.pageId);
    if(historical.id!==h.blockId||historical.revision!==h.baseRevision||!equal(historical,h.snapshot))fail("INVALID","Snapshot histórico incompatible.");
    checkpointIds.add(h.id);if(!isKnownBlock(historical)){unknown.push(h.blockId);if(!isNotebookCitationBlock(historical))unsupported.push(h.blockId);}
  }
  if(!Array.isArray(data.pending)||data.pending.length>500)fail("INVALID","Borradores inválidos.");
  const draftIds=new Set(),pendingPages=new Set();
  for(const d of data.pending){
    requireShape(d,["schemaVersion","pageId","scope","blocks"]);
    if(d.schemaVersion!==1||!equal(d.scope,scope)||!pages.has(d.pageId)||pendingPages.has(d.pageId)||!Array.isArray(d.blocks)||!d.blocks.length||d.blocks.length>500)fail("INVALID","Página de recuperación inválida.");
    pendingPages.add(d.pageId);
    for(const p of d.blocks){
      requireShape(p,["blockId","baseRevision","type","typeVersion","confirmed","draft","operation","state"]);
      const b=blocks.get(p.blockId);
      if(!b||b.pageId!==d.pageId||draftIds.has(p.blockId)||!revision(p.baseRevision)||p.baseRevision>b.revision||!isKnownBlock(p)||!["dirty","saving","offline","error","conflict","reviewed"].includes(p.state)||p.draft===null)fail("INVALID","Borrador incompatible.");
      const base={id:p.blockId,pageId:d.pageId,status:"active",type:p.type,typeVersion:p.typeVersion,revision:p.baseRevision,payload:validatePayload(p.type,p.typeVersion,p.confirmed,scope)};
      if(p.baseRevision===b.revision&&(b.type!==p.type||b.typeVersion!==p.typeVersion||!equal(b.payload,base.payload)))fail("INVALID","Base de recuperación no coincide.");
      validateBlockSave({operationId:"validate",blockId:p.blockId,expectedRevision:p.baseRevision,payload:p.draft},base,scope);
      if(p.operation!==null){
        validateBlockSave(p.operation,base,scope);
        if(p.operation.expectedRevision!==p.baseRevision)fail("INVALID","Operación pendiente incompatible.");
      }
      draftIds.add(p.blockId);
    }
  }
  if(data.uncertain!==null){
    requireShape(data.uncertain,["method","operation"]);
    if(!Object.hasOwn(validators,data.uncertain.method))fail("INVALID","Operación incierta no soportada.");
    validators[data.uncertain.method](data.uncertain.operation);
  }
  return freeze({data,summary:{pages:pages.size,blocks:blocks.size,checkpoints:checkpointIds.size,pendingBlocks:draftIds.size,uncertain:data.uncertain!==null,unknownBlockIds:[...new Set(unknown)],restorable:unknown.length===0,archiveRestorable:unsupported.length===0}});
}
// Only parse the versioned JSON envelope. No storage/network/HTML; no implicit import.
export function decodeWorkspaceBackup(text){
  if(typeof text!=="string"||text.length>BACKUP_MAX_BYTES||new TextEncoder().encode(text).length>BACKUP_MAX_BYTES)fail("LIMIT","Respaldo supera 20 MiB.");
  let data;try{data=JSON.parse(text);}catch{fail("INVALID","JSON de respaldo inválido.");}
  inspectJson(data);
  try{return checkBackup(data);}catch(e){if(e?.code)throw e;fail("INVALID","Contenido canónico de respaldo inválido.");}
}
// Trusted in-memory capture only. Caller explicitly supplies pending/uncertain.
export function encodeWorkspaceBackup({scope,confirmed,pending=[],uncertain=null}){
  const text=JSON.stringify({format,schemaVersion:1,scope,exclusions,confirmed,pending,uncertain},null,2);
  decodeWorkspaceBackup(text);return text;
}
