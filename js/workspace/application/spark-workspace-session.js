import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord,validateCompletePageTree} from "./firestore-record-codec.js";
import {repositoryFail as fail,equalRepositoryPayload as equal,WorkspaceRepositoryError,validateBlockSave} from "./workspace-repository-contract.js";
import {planFirestoreFreePageCreation} from "./firestore-template-plan.js";
import {planFirestoreBasicStructure} from "./firestore-complex-structure-plan.js";
import {validatePageTreeOperation} from "./page-tree-operation.js";
import {validateStructuralOperation} from "./structural-operation.js";

export const SPARK_CAPABILITIES=Object.freeze({flatPages:true,structure:Object.freeze(["insert","archive","restore"])});
const cap=500;
const clone=v=>JSON.parse(JSON.stringify(v));
const block=d=>({...d.record,lastOperationId:d.metadata.lastOperationId,updatedAt:d.metadata.updatedAt.seconds*1000+Math.floor(d.metadata.updatedAt.nanoseconds/1000000)});
const same=(a,b)=>equal(a,b);
const conflict=()=>fail("CONFLICT","La versión confirmada cambió.");
const unknown=()=>fail("ACK_UNKNOWN","Operación posiblemente confirmada; revise el estado.");
const unsupported=()=>fail("READ_ONLY","Operación no disponible en el plan gratuito.");
const marked=d=>d&&["workspaceVersion","treeRevision","workspaceActivationId","workspaceActivatedAt","workspaceSparkVersion","lastTreeOperationId","lastTreePageId","workspaceRestoreDigest","workspaceRestoreOperationId","purgeOperationId"].some(k=>Object.hasOwn(d,k));

// Browser port. No claim that client validation replaces deployed rules.
// Queries are server-only and outside Web SDK transactions; revision
// counters and point reads fence structural changes. No hidden retries.
export function createSparkWorkspaceSession({ownerUid,scope,signal,isCurrent,port}){
 const owner=Object.freeze({...scope}),path=(c,id)=>workspaceDocumentPath(ownerUid,owner,c,id),rootPath=path("wsPages","spark").slice(0,-2);
 const personal=owner.scopeKind==="personal",actor={uid:ownerUid,emailVerified:true};
 let closed=false;
 const current=()=>{if(closed||signal.aborted||!isCurrent())fail("SESSION_ENDED","Sesión finalizada.");};
 const get=async p=>{current();const data=await port.get(p);current();return data;};
 async function list(kind,filter={},limit=cap+1){
  current();const rows=await port.list([...rootPath,kind],{limit,...filter});current();
  if(!Array.isArray(rows)||rows.length>=limit||new Set(rows.map(r=>r.id)).size!==rows.length)fail("LIMIT","Inventario no completo.");
  return rows;
 }
 function root(data){
  if(!data){if(personal)fail("NOT_ACTIVATED","Páginas sin activar.");fail("NOT_FOUND","Proyecto no disponible.");}
  if(data.deleting===true||data.purging===true||data.status==="purging")fail("NOT_FOUND","Ámbito no disponible.");
  if(!marked(data)&&!(personal&&Object.hasOwn(data,"schemaVersion")))fail("NOT_ACTIVATED","Páginas sin activar.");
  const decoded=decodeWorkspaceRoot(owner,data);
  if(data.workspaceSparkVersion!==1)unsupported();
  path("wsPages",data.workspaceActivationId);
  return decoded;
 }
 const rootVersion=d=>[d?.workspaceActivationId,d?.workspaceSparkVersion,d?.treeRevision,d?.status,d?.deleting??false,d?.purging??false];
 async function treeSnapshot(){
  const before=await get(rootPath),meta=root(before),pages=await list("wsPages"),after=await get(rootPath);
  if(!same(rootVersion(before),rootVersion(after)))conflict();
  const tree=validateCompletePageTree(pages.map(p=>decodePageRecord(p.id,p.data)));
  if(tree.snapshot().some(p=>p.parentPageId!==null))unsupported();
  return {data:after,meta,pages,tree};
 }
 async function pageSnapshot(id){
  const tree=await treeSnapshot(),p=tree.tree.get(id);
  if(!p)fail("NOT_FOUND","Página no disponible.");
  const before=tree.pages.find(x=>x.id===id).data,records=await list("wsBlocks",{pageId:id}),after=await get(path("wsPages",id)),last=await get(rootPath);
  if(!same(before,after)||!same(rootVersion(tree.data),rootVersion(last)))conflict();
  const decoded=records.map(x=>decodeBlockRecord(x.id,x.data,owner));
  if(decoded.some(x=>x.record.pageId!==id))fail("INVALID","Inventario incompatible.");
  return {...tree,page:p,pageData:after,records,blocks:decoded.map(block),writable:tree.meta.writable&&tree.tree.visible(id)&&!decoded.some(x=>x.readOnly)};
 }
 async function mutate(fn){
  current();let staged=false;
  try{
   const result=await port.transaction(async tx=>{
    current();const plan=await fn(tx);current();
    if(plan.writes.length){staged=true;await tx.stage(plan.writes);}
    current();return plan.result;
   });current();return result;
  }catch(e){
   if(e?.code==="SESSION_ENDED")throw e;
   if(staged)unknown();
   if(e instanceof WorkspaceRepositoryError)throw e;
   fail("OFFLINE","No se pudo confirmar la operación.");
  }
 }
 async function activate(operationId){
  path("wsPages",operationId);const before=await get(rootPath);
  if(marked(before)||personal&&before!==null){root(before);return {status:before.workspaceActivationId===operationId?"replayed":"alreadyActive"};}
  if(!personal&&(!before||before.status!=="active"||before.deleting===true||before.purging===true))unsupported();
  // Known collections only; never claim a complete descendant scan. Rules
  // deny writes to them while unactivated. Do not overwrite legacy records.
  for(const kind of ["wsPages","wsBlocks","wsRevisions"])await list(kind,{},1);
  const result=await mutate(async tx=>{
   const existing=await tx.get(rootPath);
   if(!same(existing,before))conflict();
   const fields={workspaceSparkVersion:1,treeRevision:1,workspaceActivationId:operationId,...(personal?{schemaVersion:1,status:"active"}:{workspaceVersion:1})};
   return {writes:[{method:personal?"create":"update",path:rootPath,fields,serverTimestampFields:personal?["createdAt","updatedAt","workspaceActivatedAt"]:["updatedAt","workspaceActivatedAt"]}],result:{status:"activated"}};
  });
  try{const data=await get(rootPath);root(data);if(data.workspaceActivationId!==operationId)unknown();}catch{unknown();}
  return result;
 }
 async function readTree(){
  const s=await treeSnapshot();return {treeRevision:s.meta.treeRevision,pages:s.tree.snapshot(),writable:s.meta.writable};
 }
 async function readPage(id){
  const s=await pageSnapshot(id);return {page:s.page,structureRevision:s.pageData.structureRevision,visible:s.tree.visible(id),writable:s.writable,blocks:s.blocks};
 }
 async function mutateTree(input){
  const op=clone(input);validatePageTreeOperation(op);
  const i=op.intent;if(i.kind!=="create"||i.parentPageId!==null||i.templateId!=="free"||i.blockIds.length)unsupported();
  const s=await treeSnapshot();
  const result=await mutate(async tx=>{
   const data=await tx.get(rootPath);root(data);
   if(!same(rootVersion(s.data),rootVersion(data)))conflict();
   if(await tx.get(path("wsPages",i.id)))conflict();
   const plan=planFirestoreFreePageCreation({actor,scope:owner,operation:op,observation:{root:data,pages:s.pages,blockExistence:[],complete:true}});
   return {writes:plan.writes,result:{status:"confirmed",treeRevision:plan.treeRevision}};
  });
  try{const data=await get(rootPath),p=await get(path("wsPages",i.id));if(!p||data.lastTreeOperationId!==op.operationId||data.lastTreePageId!==i.id||root(data).treeRevision!==result.treeRevision||decodePageRecord(i.id,p).record.title!==i.title.trim())unknown();}catch{unknown();}
  return result;
 }
 async function mutateStructure(input){
  const op=clone(input);validateStructuralOperation(op);const i=op.intent;
  if(!SPARK_CAPABILITIES.structure.includes(i.kind))unsupported();
  const s=await pageSnapshot(op.pageId);if(!s.writable)unsupported();
  const result=await mutate(async tx=>{
   const data=await tx.get(rootPath);root(data);const p=await tx.get(path("wsPages",op.pageId));
   if(!same(rootVersion(s.data),rootVersion(data))||!same(p,s.pageData))conflict();
   const records=[];
   for(const b of s.records){const value=await tx.get(path("wsBlocks",b.id));if(!value||!same(value,b.data))conflict();records.push({id:b.id,data:value});}
   const newBlock=i.newId?{id:i.newId,exists:!!await tx.get(path("wsBlocks",i.newId))}:null;
   const checkpointExistence=i.kind==="insert"?[]:[{blockId:i.id,id:op.operationId,exists:!!await tx.get(path("wsRevisions",op.operationId))}];
   const plan=planFirestoreBasicStructure({actor,scope:owner,operation:op,observation:{root:data,pages:s.pages,complete:true,blocks:records,completeBlocks:true,newBlock,checkpointExistence}});
   if(plan.changedIds.length!==1||plan.writes.length!==(i.kind==="insert"?2:3))unsupported();
   return {writes:plan.writes,result:{status:"confirmed",structureRevision:plan.structureRevision}};
  });
  try{const p=await readPage(op.pageId),b=p.blocks.find(b=>b.id===(i.newId??i.id));if(p.structureRevision!==result.structureRevision||b?.lastOperationId!==op.operationId)unknown();}catch{unknown();}
  return result;
 }
 async function saveBlock(input){
  const op=clone(input),target=path("wsBlocks",op.blockId);
  const result=await mutate(async tx=>{
   const data=await tx.get(rootPath);if(!root(data).writable)unsupported();
   const stored=await tx.get(target);if(!stored)fail("NOT_FOUND","Bloque no disponible.");
   const d=decodeBlockRecord(op.blockId,stored,owner),b=d.record,p=await tx.get(path("wsPages",b.pageId));
   if(!p||p.status!=="active"||p.parentPageId!==null)unsupported();
   const payload=validateBlockSave(op,b,owner);
   if(b.revision===op.expectedRevision+1&&d.metadata.lastOperationId===op.operationId&&d.metadata.lastOperationKind==="save"&&same(payload,b.payload))return {writes:[],result:{replayed:true}};
   if(b.revision!==op.expectedRevision||d.metadata.lastOperationId===op.operationId)conflict();
   if(b.revision>=Number.MAX_SAFE_INTEGER)fail("LIMIT","Revisión agotada.");
   return {writes:[{method:"update",path:target,fields:{payload,revision:b.revision+1,lastOperationId:op.operationId,lastOperationKind:"save"},serverTimestampFields:["updatedAt"]}],result:{replayed:false}};
  });
  try{
   const stored=await get(target);if(!stored)unknown();const b=block(decodeBlockRecord(op.blockId,stored,owner));
   if(b.revision!==op.expectedRevision+1||b.lastOperationId!==op.operationId||!same(b.payload,op.payload))unknown();
   return {status:"confirmed",block:b,...result};
  }catch{unknown();}
 }
 return Object.freeze({capabilities:SPARK_CAPABILITIES,activate,readTree,readPage,mutateTree,mutateStructure,saveBlock,close(){closed=true;}});
}
