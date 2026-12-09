import {createPageTree} from "../domain/page-tree.js";
import {validateRestoreCheckpoint,planCheckpointRestore} from "./block-checkpoint.js";
import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord,decodeCheckpointRecord,encodeCheckpointRecord} from "./firestore-record-codec.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";

const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const stamp=Object.freeze({seconds:0,nanoseconds:0});
// Same-block content restore only. A prior split/join is not reversed as
// a multi-block operation. Observations must be trusted transaction reads.
export function planFirestoreCheckpointRestore({actor,scope,operation,observation}){
  if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
  validateRestoreCheckpoint(operation);
  const op=operation,path=(collection,id)=>workspaceDocumentPath(actor.uid,scope,collection,id);
  const blockPath=path("wsBlocks",op.blockId);
  path("wsPages",op.pageId);path("wsRevisions",op.checkpointId);path("wsRevisions",op.operationId);
  if(!exact(observation,["root","pages","complete","block","source","reservation"])||
    observation.complete!==true||!Array.isArray(observation.pages)||observation.pages.length>500)
    fail("INVALID","Inventario de páginas incompleto.");
  const root=decodeWorkspaceRoot(scope,observation.root);
  if(!root.writable)fail("READ_ONLY","Ámbito no editable.");
  const pages=createPageTree(observation.pages.map(p=>{
    if(!exact(p,["id","data"]))fail("INVALID","Observación de página inválida.");
    return decodePageRecord(p.id,p.data).record;
  }));
  if(!pages.visible(op.pageId))fail("NOT_FOUND","Página no disponible.");
  if(!observation.block||!observation.source)fail("NOT_FOUND","Bloque o versión no disponible.");
  const b=decodeBlockRecord(op.blockId,observation.block,scope);
  const source=decodeCheckpointRecord(op.checkpointId,observation.source,scope);
  if(source.record.blockId!==op.blockId||source.record.pageId!==op.pageId||b.record.pageId!==op.pageId)
    fail("NOT_FOUND","Bloque o versión no disponible.");
  if(source.record.targetRevision>b.record.revision)fail("CONFLICT","Versión histórica posterior al bloque actual.");
  if(b.metadata.lastOperationId===op.operationId||source.metadata.operationId===op.operationId)fail("CONFLICT","Operación ya utilizada; requiere reconciliación.");
  const restored=planCheckpointRestore({op,block:b.record,checkpoint:source.record,scope});
  const reservation=observation.reservation;
  if(!exact(reservation,["id","exists"])||typeof reservation.exists!=="boolean")fail("INVALID","Reserva histórica incompleta.");
  const historyPath=path("wsRevisions",reservation.id);
  if(reservation.id===op.checkpointId||reservation.exists)fail("CONFLICT","Identidad histórica ya utilizada.");
  const history=encodeCheckpointRecord({id:reservation.id,blockId:op.blockId,pageId:op.pageId,
    baseRevision:b.record.revision,targetRevision:restored.revision,reason:"restoreCheckpoint",snapshot:b.record,createdAt:0},
    {schemaVersion:1,operationId:op.operationId,sourceCheckpointId:op.checkpointId,createdAt:stamp},scope);
  const {createdAt,...fields}=history;
  return freeze({protocol:"trusted-checkpoint-restore-v1",scope:{...scope},pageId:op.pageId,blockId:op.blockId,operationId:op.operationId,
    observedTreeRevision:root.treeRevision,expectedRevision:op.expectedRevision,blockRevision:restored.revision,checkpointId:reservation.id,
    authorized:false,clientRulesSupported:false,requiresSingleTransaction:true,
    writes:[
      {method:"update",path:blockPath,fields:{payload:restored.payload,revision:restored.revision,lastOperationId:op.operationId,lastOperationKind:"restoreCheckpoint"},serverTimestampFields:["updatedAt"]},
      {method:"create",path:historyPath,fields,serverTimestampFields:["createdAt"]}
    ]});
}
