import {validBlockId,isKnownBlock,validatePayload} from "../domain/block-schema.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const baseKeys=["operationId","pageId","blockId","expectedRevision"];
function validBase(op,extra){
  if(!shape(op,[...baseKeys,...extra])||!["operationId","pageId","blockId"].every(k=>validBlockId(op[k]))||!Number.isSafeInteger(op.expectedRevision)||op.expectedRevision<1)fail("INVALID","Operación de historial inválida.");
}
export function validateNamedCheckpoint(op){
  validBase(op,["label"]);
  if(typeof op.label!=="string"||!op.label.trim()||op.label!==op.label.trim()||op.label.length>120||/[\u0000-\u001f\u007f]/u.test(op.label))fail("INVALID","Nombre de versión inválido.");
}
export function validateRestoreCheckpoint(op){
  validBase(op,["checkpointId"]);
  if(typeof op.checkpointId!=="string"||!op.checkpointId||op.checkpointId.length>512)fail("INVALID","Identidad de versión inválida.");
}
export function checkpointSnapshot(block){
  const {lastOperationId,updatedAt,...canonical}=block;
  return Object.freeze(canonical);
}
export function planCheckpointRestore({op,block,checkpoint,scope}){
  validateRestoreCheckpoint(op);
  if(!block||block.id!==op.blockId||block.pageId!==op.pageId||block.status!=="active"||!checkpoint||checkpoint.id!==op.checkpointId||checkpoint.pageId!==op.pageId||checkpoint.blockId!==op.blockId)fail("NOT_FOUND","Bloque o versión no disponible.");
  if(block.revision!==op.expectedRevision)fail("CONFLICT","La revisión cambió; vuelva a comparar las versiones.");
  const historical=checkpoint.snapshot;
  if(!historical||historical.id!==block.id||historical.pageId!==block.pageId||historical.type!==block.type||historical.typeVersion!==block.typeVersion||!isKnownBlock(block)||!["paragraph","heading","list","quoteText","todo"].includes(block.type))fail("READ_ONLY","Esta versión requiere una restauración estructural o no admite edición.");
  if(block.revision>=Number.MAX_SAFE_INTEGER)fail("INVALID","Revisión agotada.");
  const payload=validatePayload(block.type,block.typeVersion,historical.payload,scope);
  return Object.freeze({...checkpointSnapshot(block),payload,revision:block.revision+1});
}
