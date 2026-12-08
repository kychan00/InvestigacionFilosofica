import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord,decodeCheckpointRecord,validateCompletePageTree} from "./firestore-record-codec.js";
import {repositoryFail as fail,equalRepositoryPayload as equal,WorkspaceRepositoryError} from "./workspace-repository-contract.js";
import {readAccountFence} from "./workspace-account-fence.js";
import {readWorkspaceUnfenced} from "./workspace-lifecycle-plan.js";
import {validateScope} from "../domain/block-schema.js";
import {validatePageTreeOperation} from "./page-tree-operation.js";
import {validateStructuralOperation} from "./structural-operation.js";
import {validateNamedCheckpoint,validateRestoreCheckpoint} from "./block-checkpoint.js";
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const clone=v=>freeze(JSON.parse(JSON.stringify(v)));
const millis=t=>t.seconds*1000+Math.floor(t.nanoseconds/1000000);
const order=(a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0);
const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
async function list(tx,path,filter={},cap=500){
 const found=await tx.list(path,{limit:cap+1,...filter});
 if(!exact(found,["complete","records"])||found.complete!==true||!Array.isArray(found.records)||found.records.length>cap)fail("LIMIT","Inventario no completo.");
 return found.records;
}
const publicBlock=d=>Object.freeze({...d.record,lastOperationId:d.metadata.lastOperationId,updatedAt:millis(d.metadata.updatedAt)});
// Trusted local service bridge, not a browser SDK or authorization endpoint.
// Port identity must be bound by its trusted factory, never by a caller's UID.
export function createFirestoreWorkspaceSession({emulatorOnly,actor,scope,readTransaction,execute}={}){
 if(emulatorOnly!==true)fail("INVALID","Sesión de emulador requerida.");
 return buildSession({emulatorOnly:true,actor,scope,readTransaction,execute});
}
export function createServiceFirestoreWorkspaceSession({serverOnly,actor,scope,readTransaction,execute}={}){
 if(serverOnly!==true||actor?.revocationChecked!==true)fail("INVALID","Sesión de servicio requerida.");
 return buildSession({emulatorOnly:false,actor,scope,readTransaction,execute});
}
function buildSession({emulatorOnly,actor,scope,readTransaction,execute}){
 if(actor?.emailVerified!==true||typeof readTransaction!=="function"||typeof execute!=="function")fail("INVALID","Sesión transaccional requerida.");
 const owner=freeze({...validateScope(scope)}),uid=actor.uid,path=(c,id)=>workspaceDocumentPath(uid,owner,c,id),rootPath=path("wsPages","session").slice(0,-2);
 let closed=false;
 const current=()=>{if(closed)fail("SESSION_ENDED","Sesión finalizada.");};
 async function read(fn){
  current();
  try{
   const result=await readTransaction(async tx=>{
    await readAccountFence(tx,uid);
    await readWorkspaceUnfenced(tx,uid,owner);
    const data=await tx.get(rootPath);if(!data)fail("NOT_FOUND","Ámbito no disponible.");
    const root=decodeWorkspaceRoot(owner,data);
    const decoded=(await list(tx,[...rootPath,"wsPages"])).map(p=>decodePageRecord(p.id,p.data));
    let tree;try{tree=validateCompletePageTree(decoded);}catch{fail("INVALID","Árbol no compatible.");}
    return fn(tx,root,tree,decoded);
   });
   current();return result;
  }catch(e){if(e instanceof WorkspaceRepositoryError)throw e;fail("OFFLINE","Lectura no confirmada.");}
 }
 async function pageFrom(tx,root,tree,decoded,pageId){
  path("wsPages",pageId);const page=tree.get(pageId);if(!page)fail("NOT_FOUND","Página no disponible.");
  const blocks=(await list(tx,[...rootPath,"wsBlocks"],{pageId})).map(b=>decodeBlockRecord(b.id,b.data,owner));
  if(blocks.some(b=>b.record.pageId!==pageId)||new Set(blocks.map(b=>b.record.id)).size!==blocks.length)fail("INVALID","Inventario de bloques inválido.");
  return freeze({page,structureRevision:decoded.find(d=>d.record.id===pageId).metadata.structureRevision,visible:tree.visible(pageId),
   writable:root.writable&&tree.visible(pageId)&&!blocks.some(b=>b.readOnly),blocks:blocks.map(publicBlock).sort(order),synthetic:false,emulatorOnly});
 }
 const readTree=()=>read((tx,root,tree)=>freeze({treeRevision:root.treeRevision,pages:tree.snapshot(),writable:root.writable,synthetic:false,emulatorOnly}));
 const readPage=pageId=>read((tx,root,tree,decoded)=>pageFrom(tx,root,tree,decoded,pageId));
 const listCheckpoints=pageId=>read(async(tx,root,tree)=>{
  path("wsPages",pageId);if(!tree.get(pageId))fail("NOT_FOUND","Página no disponible.");
  const records=(await list(tx,[...rootPath,"wsRevisions"],{pageId},500)).map(h=>decodeCheckpointRecord(h.id,h.data,owner).record);
  if(records.some(h=>h.pageId!==pageId))fail("INVALID","Historial de otra página.");
  return freeze(records.sort((a,b)=>b.createdAt-a.createdAt||(a.id<b.id?-1:a.id>b.id?1:0)));
 });
 const unknown=()=>fail("ACK_UNKNOWN","Operación posiblemente confirmada; vuelva a comparar el estado.");
 async function command(kind,op,hydrate){
  current();const request=clone(op);
  const ack=await execute(kind,owner,request);
  if(ack?.status!=="confirmed"||ack.kind!==kind||ack.operationId!==request.operationId)unknown();
  // A receipt proves historical completion, NOT current block contents.
  // A second consistent read must still match the original operation.
  try{current();return await hydrate(ack,request);}catch(e){if(e?.code==="SESSION_ENDED")throw e;unknown();}
 }
 function blockAck(ack,op,b){
  if(!b||b.id!==op.blockId||b.pageId!==ack.pageId||b.status!=="active"||b.revision!==op.expectedRevision+1||b.lastOperationId!==op.operationId||ack.blockRevision!==b.revision)unknown();
  return b;
 }
 async function saveBlock(op){
  current();if(!exact(op,["operationId","blockId","expectedRevision","payload"]))fail("INVALID","Guardado incompatible.");
  const original=clone(op);
  // Resolve the immutable block's page in a consistent read, even for replay.
  const pageId=await read(async(tx,root,tree)=>{
   const b=await tx.get(path("wsBlocks",original.blockId));if(!b)fail("NOT_FOUND","Bloque no disponible.");
   return decodeBlockRecord(original.blockId,b,owner).record.pageId;
  });
  return command("save",{...original,pageId},async(ack,request)=>{
   const p=await readPage(pageId),b=blockAck(ack,request,p.blocks.find(b=>b.id===request.blockId));
   if(!p.writable||!equal(b.payload,request.payload))unknown();
   return freeze({status:"confirmed",block:b,replayed:ack.replayed===true});
  });
 }
 function historyRecord(tx,ack,op){
  return tx.get(path("wsRevisions",ack.checkpointId)).then(data=>{
   if(!data)unknown();const d=decodeCheckpointRecord(ack.checkpointId,data,owner);
   if(d.metadata.operationId!==op.operationId||d.record.pageId!==op.pageId||d.record.blockId!==op.blockId||d.record.baseRevision!==op.expectedRevision)unknown();
   return d.record;
  });
 }
 function createCheckpoint(op){
  validateNamedCheckpoint(op);
  return command("named",op,(ack,request)=>read(async(tx)=>{
   const checkpoint=await historyRecord(tx,ack,request);
   if(checkpoint.reason!=="named"||checkpoint.label!==request.label||checkpoint.targetRevision!==request.expectedRevision)unknown();
   return freeze({status:"confirmed",checkpoint,replayed:ack.replayed===true});
  }));
 }
 function restoreCheckpoint(op){
  validateRestoreCheckpoint(op);
  return command("restoreCheckpoint",op,(ack,request)=>read(async(tx,root,tree,decoded)=>{
   const p=await pageFrom(tx,root,tree,decoded,request.pageId),b=blockAck(ack,request,p.blocks.find(b=>b.id===request.blockId));
   const checkpoint=await historyRecord(tx,ack,request);
   const source=await tx.get(path("wsRevisions",request.checkpointId));
   if(!p.writable||checkpoint.reason!=="restoreCheckpoint"||checkpoint.targetRevision!==b.revision||!source||
    !equal(decodeCheckpointRecord(request.checkpointId,source,owner).record.snapshot.payload,b.payload))unknown();
   return freeze({status:"confirmed",block:b,checkpoint,replayed:ack.replayed===true});
  }));
 }
 // Hydrate exact changed records from receipt vectors, never from a
 // whole current snapshot masquerading as the historical result.
 function checkedVector(v){
  if(!Array.isArray(v)||v.length>16||new Set(v.map(x=>x?.id)).size!==v.length||v.some(x=>!exact(x,["id","revision"])||!Number.isSafeInteger(x.revision)||x.revision<1))unknown();
  return v;
 }
 function mutateTree(op){
  current();validatePageTreeOperation(op);
  const kind=op.intent.kind==="create"?(op.intent.templateId==="free"?"freePage":"template"):op.intent.kind==="move"?"pageMove":"pageMetadata";
  return command(kind,op,(ack,request)=>read(async(tx,root,tree)=>{
   if(!root.writable||root.treeRevision!==ack.treeRevision||ack.treeRevision!==request.expectedTreeRevision+(ack.noOp?0:1))unknown();
   const pages=checkedVector(ack.changedPages).map(v=>{const p=tree.get(v.id);if(!p||p.revision!==v.revision)unknown();return p;});
   const blocks=[];
   for(const v of checkedVector(ack.changedBlocks)){
    const data=await tx.get(path("wsBlocks",v.id));if(!data)unknown();
    const d=decodeBlockRecord(v.id,data,owner);
    if(d.record.revision!==v.revision||d.record.pageId!==request.intent.id||d.metadata.lastOperationId!==request.operationId)unknown();
    blocks.push(publicBlock(d));
   }
   if(ack.noOp?(pages.length||blocks.length):(!pages.length||root.lastTreeOperationId!==request.operationId||root.lastTreePageId!==request.intent.id))unknown();
   return freeze({status:"confirmed",treeRevision:ack.treeRevision,pages,blocks,replayed:ack.replayed===true});
  }));
 }
 function mutateStructure(op){
  current();validateStructuralOperation(op);
  const kind=op.intent.kind==="move"?"blockMove":["insert","archive","restore"].includes(op.intent.kind)?"basicStructure":"complex";
  return command(kind,op,(ack,request)=>read(async(tx,root,tree,decoded)=>{
   const p=await pageFrom(tx,root,tree,decoded,request.pageId),meta=decoded.find(d=>d.record.id===request.pageId).metadata;
   if(!p.writable||p.structureRevision!==ack.structureRevision||ack.structureRevision!==request.expectedStructureRevision+(ack.noOp?0:1))unknown();
   const blocks=checkedVector(ack.changedBlocks).map(v=>{const b=p.blocks.find(b=>b.id===v.id);if(!b||b.revision!==v.revision||b.lastOperationId!==request.operationId)unknown();return b;});
   if(ack.noOp?blocks.length:(!blocks.length||meta.lastStructureOperationId!==request.operationId))unknown();
   const expected=new Map(request.expectedRevisions.map(v=>[v.id,v.revision]));
   for(const b of blocks)expected.set(b.id,b.revision);
   if(expected.size!==p.blocks.length||p.blocks.some(b=>expected.get(b.id)!==b.revision))unknown();
   return freeze({status:"confirmed",structureRevision:ack.structureRevision,blocks,replayed:ack.replayed===true});
  }));
 }
 return Object.freeze({readTree,readPage,listCheckpoints,saveBlock,createCheckpoint,restoreCheckpoint,mutateTree,mutateStructure,close(){closed=true;}});
}
