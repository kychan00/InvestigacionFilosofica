import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord,decodeCheckpointRecord,validateCompletePageTree} from "./firestore-record-codec.js";
import {repositoryFail as fail,equalRepositoryPayload as equal,WorkspaceRepositoryError} from "./workspace-repository-contract.js";
import {readAccountFence} from "./workspace-account-fence.js";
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
 if(emulatorOnly!==true||actor?.emailVerified!==true||typeof readTransaction!=="function"||typeof execute!=="function")fail("INVALID","Sesión de emulador requerida.");
 const owner=freeze({...validateScope(scope)}),uid=actor.uid,path=(c,id)=>workspaceDocumentPath(uid,owner,c,id),rootPath=path("wsPages","session").slice(0,-2);
 let closed=false;
 const current=()=>{if(closed)fail("SESSION_ENDED","Sesión finalizada.");};
 async function read(fn){
  current();
  try{
   const result=await readTransaction(async tx=>{
    await readAccountFence(tx,uid);
    const data=await tx.get(rootPath);if(!data)fail("NOT_FOUND","Ámbito no disponible.");
    const root=decodeWorkspaceRoot(owner,data);
    const decoded=(await list(tx,[...rootPath,"wsPages"])).map(p=>decodePageRecord(p.id,p.data));
    let tree;try{tree=validateCompletePageTree(decoded);}catch{fail("INVALID","Árbol no compatible.");}
    return fn(tx,root,tree,decoded);
   });
   current();return result;
  }catch(e){if(e instanceof WorkspaceRepositoryError)throw e;fail("OFFLINE","Lectura del emulador no confirmada.");}
 }
 async function pageFrom(tx,root,tree,decoded,pageId){
  path("wsPages",pageId);const page=tree.get(pageId);if(!page)fail("NOT_FOUND","Página no disponible.");
  const blocks=(await list(tx,[...rootPath,"wsBlocks"],{pageId})).map(b=>decodeBlockRecord(b.id,b.data,owner));
  if(blocks.some(b=>b.record.pageId!==pageId)||new Set(blocks.map(b=>b.record.id)).size!==blocks.length)fail("INVALID","Inventario de bloques inválido.");
  return freeze({page,structureRevision:decoded.find(d=>d.record.id===pageId).metadata.structureRevision,visible:tree.visible(pageId),
   writable:root.writable&&tree.visible(pageId)&&!blocks.some(b=>b.readOnly),blocks:blocks.map(publicBlock).sort(order),synthetic:false,emulatorOnly:true});
 }
 const readTree=()=>read((tx,root,tree)=>freeze({treeRevision:root.treeRevision,pages:tree.snapshot(),writable:root.writable,synthetic:false,emulatorOnly:true}));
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
 // Initial editor bridge deliberately does not claim full repository parity.
 // Unavailable commands fail before writes; a later cut will hydrate their
 // exact changed-record sets, not infer them from historical counters.
 function mutateTree(op){current();validatePageTreeOperation(op);fail("READ_ONLY","Mutación de árbol aún no conectada al editor.");}
 function mutateStructure(op){current();validateStructuralOperation(op);fail("READ_ONLY","Mutación estructural aún no conectada al editor.");}
 return Object.freeze({readTree,readPage,listCheckpoints,saveBlock,createCheckpoint,restoreCheckpoint,mutateTree,mutateStructure,close(){closed=true;}});
}
