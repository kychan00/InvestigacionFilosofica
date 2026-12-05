import {validBlockId,validateScope,isKnownBlock,validatePayload} from "../domain/block-schema.js";
export class WorkspaceRepositoryError extends Error{
  constructor(code,message){super(message);this.name="WorkspaceRepositoryError";this.code=code;}
}
export const repositoryFail=(code,message)=>{throw new WorkspaceRepositoryError(code,message);};
const fail=repositoryFail;
export function repositoryScopeKey(uid,scope){
  if(!validBlockId(uid))fail("INVALID","Identidad sintética inválida.");
  validateScope(scope);
  return JSON.stringify([uid,scope.scopeKind,scope.projectId??null]);
}
const plain=v=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
export function validateBlockSave(operation,block,scope){
  if(!plain(operation)||Object.keys(operation).length!==4||!["operationId","blockId","expectedRevision","payload"].every(k=>Object.hasOwn(operation,k))||
    !validBlockId(operation.operationId)||!validBlockId(operation.blockId)||!Number.isSafeInteger(operation.expectedRevision)||operation.expectedRevision<1)fail("INVALID","Operación de guardado inválida.");
  if(!block||block.id!==operation.blockId||block.status!=="active")fail("NOT_FOUND","Bloque no disponible.");
  if(!isKnownBlock(block))fail("READ_ONLY","Versión de bloque desconocida.");
  if(["pageRef","workRef","noteRef","citationRef","divider"].includes(block.type))fail("READ_ONLY","El bloque no admite edición de contenido.");
  const payload=validatePayload(block.type,block.typeVersion,operation.payload,scope);
  if(block.type==="paragraph"&&payload.semanticRole!==block.payload.semanticRole||block.type==="quoteText"&&payload.attribution!==block.payload.attribution)fail("READ_ONLY","Los metadatos académicos requieren un comando explícito.");
  return payload;
}
// Canonical JSON equality independent of object key ordering, not of array order.
const stable=v=>Array.isArray(v)?v.map(stable):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,stable(v[k])])):v;
export const equalRepositoryPayload=(a,b)=>JSON.stringify(stable(a))===JSON.stringify(stable(b));
