import {createPageTree} from "../domain/page-tree.js";
import {createBlockDocument} from "../domain/block-document.js";
import {validateStructuralOperation,planStructuralOperation} from "./structural-operation.js";
import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord,encodeBlockRecord,encodeCheckpointRecord} from "./firestore-record-codec.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const stamp=Object.freeze({seconds:0,nanoseconds:0});
const omit=(v,keys)=>Object.fromEntries(Object.entries(v).filter(([k])=>!keys.includes(k)));
const destructive=(before,after)=>before&&(!equal(before.payload,after.payload)||before.type!==after.type||before.status!==after.status);
const order=(a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0);
const supported=new Set(["duplicate","split","join","convertSlash"]);

// Pure plan only. Observations and checkpoint reservations must come from
// the future trusted executor's single transaction, never browser data.
// The executor may calculate required checkpoint targets before reading their
// reserved IDs, but must finish ALL reads before its first write.
function planStructure({actor,scope,operation,observation},basic){
  if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
  validateStructuralOperation(operation);
  const i=operation.intent;
  if(!(basic?["insert","archive","restore"].includes(i.kind):supported.has(i.kind)))fail("INVALID","Comando complejo no disponible.");
  const path=(collection,id)=>workspaceDocumentPath(actor.uid,scope,collection,id);
  path("wsPages",operation.operationId);path("wsPages",operation.pageId);
  if(!exact(observation,["root","pages","complete","blocks","completeBlocks","newBlock","checkpointExistence"])||
    observation.complete!==true||observation.completeBlocks!==true||!Array.isArray(observation.pages)||observation.pages.length>500||
    !Array.isArray(observation.blocks)||observation.blocks.length>500||!Array.isArray(observation.checkpointExistence)||observation.checkpointExistence.length>2)
    fail("INVALID","Inventario transaccional incompleto.");
  const root=decodeWorkspaceRoot(scope,observation.root);
  if(!root.writable)fail("READ_ONLY","Ámbito no editable.");
  const decoded=observation.pages.map(p=>{
    if(!exact(p,["id","data"]))fail("INVALID","Observación de página inválida.");
    return decodePageRecord(p.id,p.data);
  });
  const pages=createPageTree(decoded.map(d=>d.record));
  if(!pages.get(operation.pageId)||!pages.visible(operation.pageId))fail("NOT_FOUND","Página no disponible.");
  const meta=decoded.find(d=>d.record.id===operation.pageId).metadata;
  if(meta.structureRevision!==operation.expectedStructureRevision)fail("CONFLICT","La estructura cambió.");
  if(meta.lastStructureOperationId===operation.operationId)fail("CONFLICT","Operación ya utilizada; requiere reconciliación.");
  const all=observation.blocks.map(b=>{
    if(!exact(b,["id","data"]))fail("INVALID","Observación de bloque inválida.");
    const d=decodeBlockRecord(b.id,b.data,scope);
    if(d.record.pageId!==operation.pageId)fail("INVALID","Bloque de otra página.");
    return d;
  });
  if(all.some(d=>d.metadata.lastOperationId===operation.operationId))fail("CONFLICT","Identidad operacional ya utilizada.");
  const model=createBlockDocument({pageId:operation.pageId,scope,initial:all.map(d=>d.record)});
  const records=model.snapshot(),target=model.get(i.id);
  if(i.kind!=="insert"&&(!target||target.status!==(i.kind==="restore"?"trashed":"active")))fail("NOT_FOUND","Bloque no disponible.");
  if(i.newId){
    path("wsBlocks",i.newId);
    if(!exact(observation.newBlock,["id","exists"])||observation.newBlock.id!==i.newId||typeof observation.newBlock.exists!=="boolean")fail("INVALID","Falta lectura de existencia del nuevo bloque.");
    if(observation.newBlock.exists||model.get(i.newId))fail("CONFLICT","Identidad de bloque ya utilizada.");
    if(records.length>=500)fail("LIMIT","Límite de bloques alcanzado.");
  }else if(observation.newBlock!==null)fail("INVALID","Lectura de creación no solicitada.");
  const changes=planStructuralOperation({op:operation,scope,records,structureRevision:meta.structureRevision,hasId:id=>id!==i.newId||observation.newBlock?.exists!==false});
  const required=changes.filter(c=>destructive(c.before,c.after));
  if(required.length>2)fail("INVALID","Demasiados snapshots destructivos.");
  const requiredIds=new Set(required.map(c=>c.before.id)),reservations=new Map(),historyIds=new Set();
  for(const entry of observation.checkpointExistence){
    if(!exact(entry,["blockId","id","exists"])||typeof entry.exists!=="boolean"||!requiredIds.has(entry.blockId)||reservations.has(entry.blockId)||historyIds.has(entry.id))fail("INVALID","Reserva histórica incompatible.");
    path("wsRevisions",entry.id);
    if(entry.exists)fail("CONFLICT","Checkpoint ya existente; requiere reconciliación.");
    reservations.set(entry.blockId,entry.id);historyIds.add(entry.id);
  }
  if(reservations.size!==required.length)fail("INVALID","Faltan reservas históricas.");
  const changed=new Map(changes.map(c=>[c.after.id,c.after]));
  const final=[...records.map(b=>changed.get(b.id)??b),...changes.filter(c=>!c.before).map(c=>c.after)];
  createBlockDocument({pageId:operation.pageId,scope,initial:final});
  const desired=model.active().map(b=>b.id);
  if(i.kind==="duplicate"||i.kind==="split")desired.splice(desired.indexOf(i.id)+1,0,i.newId);
  if(i.kind==="join")desired.splice(desired.indexOf(i.followingId),1);
  if(basic){
    const expected=createBlockDocument({pageId:operation.pageId,scope,initial:records});
    if(i.kind==="insert")expected.insert({id:i.newId,type:i.type,beforeId:i.beforeId});
    else if(i.kind==="archive")expected.trash(i.id);else expected.restore(i.id);
    desired.splice(0,desired.length,...expected.active().map(b=>b.id));
  }
  if(!equal(final.filter(b=>b.status==="active").sort(order).map(b=>b.id),desired))fail("INVALID","El orden planificado no coincide con el comando.");
  const writes=[],checkpoints=[];
  if(changes.length)writes.push({method:"update",path:path("wsPages",operation.pageId),fields:{structureRevision:meta.structureRevision+1,lastStructureOperationId:operation.operationId,lastStructureBlockId:i.id??i.newId},serverTimestampFields:["updatedAt"]});
  for(const {before,after} of changes){
    if(after.pageId!==operation.pageId||before&&(before.id!==after.id||before.revision+1!==after.revision)||!before&&(after.id!==i.newId||after.revision!==1))fail("INVALID","Identidad o revisión incompatible.");
    const encoded=encodeBlockRecord(after,{lastOperationId:operation.operationId,lastOperationKind:"structure",createdAt:stamp,updatedAt:stamp},scope);
    if(!before){
      writes.push({method:"create",path:path("wsBlocks",after.id),fields:omit(encoded,["createdAt","updatedAt"]),serverTimestampFields:["createdAt","updatedAt"]});
    }else{
      const fields={revision:after.revision,lastOperationId:operation.operationId,lastOperationKind:"structure"};
      for(const k of ["rank","status","type","typeVersion","payload"])if(!equal(before[k],after[k]))fields[k]=encoded[k];
      writes.push({method:"update",path:path("wsBlocks",after.id),fields,serverTimestampFields:["updatedAt"]});
    }
    if(destructive(before,after)){
      const id=reservations.get(before.id);
      const record={id,blockId:before.id,pageId:operation.pageId,baseRevision:before.revision,targetRevision:after.revision,reason:i.kind,snapshot:before,createdAt:0};
      const encodedHistory=encodeCheckpointRecord(record,{schemaVersion:1,operationId:operation.operationId,createdAt:stamp},scope);
      writes.push({method:"create",path:path("wsRevisions",id),fields:omit(encodedHistory,["createdAt"]),serverTimestampFields:["createdAt"]});
      checkpoints.push({id,blockId:before.id,baseRevision:before.revision,targetRevision:after.revision});
    }
  }
  return freeze({protocol:"trusted-complex-structure-v1",kind:i.kind,scope:{...scope},pageId:operation.pageId,operationId:operation.operationId,
    observedTreeRevision:root.treeRevision,expectedStructureRevision:meta.structureRevision,structureRevision:meta.structureRevision+(changes.length?1:0),
    authorized:false,clientRulesSupported:false,requiresSingleTransaction:true,noOp:!changes.length,changedIds:changes.map(c=>c.after.id),checkpoints,writes});
}

export const planFirestoreComplexStructure=args=>planStructure(args,false);
export const planFirestoreBasicStructure=args=>planStructure(args,true);
