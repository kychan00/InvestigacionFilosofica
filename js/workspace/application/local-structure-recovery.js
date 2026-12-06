import {validBlockId,validateScope,isKnownBlock,validatePayload} from "../domain/block-schema.js";
import {planStructuralOperation,validateStructuralOperation,MAX_STRUCTURAL_CHANGES} from "./structural-operation.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const rev=n=>Number.isSafeInteger(n)&&n>=1;
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const canonical=({lastOperationId,updatedAt,...b})=>b;
function record(b,scope,pageId){
 if(!shape(b,["id","pageId","rank","revision","schemaVersion","status","type","typeVersion","payload"])||!validBlockId(b.id)||b.pageId!==pageId||!Number.isSafeInteger(b.rank)||b.rank<1||!rev(b.revision)||b.schemaVersion!==1||!["active","trashed"].includes(b.status)||!isKnownBlock(b))fail("INVALID","Bloque estructural inválido.");
 return {...b,payload:validatePayload(b.type,b.typeVersion,b.payload,scope)};
}
// Validated evidence only: no repository, no network, no replay.
export function prepareLocalStructure({op,scope,records,structureRevision}){
 const changes=planStructuralOperation({op,scope,records,structureRevision,hasId:id=>records.some(b=>b.id===id)});
 return readLocalStructure({schemaVersion:1,kind:"structure",scope,pageId:op.pageId,operation:op,changes},scope,op.pageId);
}
export function readLocalStructure(value,scope,pageId){
 validateScope(scope);
 if(!shape(value,["schemaVersion","kind","scope","pageId","operation","changes"])||value.schemaVersion!==1||value.kind!=="structure"||value.pageId!==pageId||!equal(value.scope,scope)||!Array.isArray(value.changes)||value.changes.length>MAX_STRUCTURAL_CHANGES)fail("INVALID","Evidencia estructural inválida.");
 const op=validateStructuralOperation(value.operation);
 if(op.pageId!==pageId||op.expectedStructureRevision===Number.MAX_SAFE_INTEGER)fail("INVALID","Identidad estructural inválida.");
 const vector=new Map(op.expectedRevisions.map(e=>[e.id,e.revision])),seen=new Set();
 const intent=op.intent;
 for(const key of ["id","followingId","beforeId"])if(intent[key]!=null&&!vector.has(intent[key]))fail("INVALID","El comando no corresponde al vector.");
 if(intent.newId&&vector.has(intent.newId))fail("INVALID","El bloque nuevo ya existe en la base.");
 const changes=value.changes.map(c=>{
  if(!shape(c,["before","after"]))fail("INVALID","Cambio estructural inválido.");
  const after=record(c.after,scope,pageId),before=c.before===null?null:record(c.before,scope,pageId);
  if(seen.has(after.id)||(!before&&(vector.has(after.id)||after.id!==op.intent.newId||after.revision!==1))||(before&&(before.id!==after.id||vector.get(before.id)!==before.revision||after.revision!==before.revision+1||equal({...after,revision:before.revision},before))))fail("INVALID","Revisión estructural incompatible.");
  seen.add(after.id);return {before,after};
 });
 if(op.intent.newId&&!changes.some(c=>c.before===null&&c.after.id===op.intent.newId))fail("INVALID","Falta el bloque nuevo.");
 return freeze(JSON.parse(JSON.stringify({...value,operation:op,changes})));
}
function vectorMatches(blocks,vector){
 return blocks.length===vector.size&&new Set(blocks.map(b=>b.id)).size===blocks.length&&blocks.every(b=>vector.get(b.id)===b.revision);
}
// Reconstruct the original base when the current vector permits it, then
// run the same planner. A plausible subset of changed blocks is not proof.
function matchesPlan(e,records){
 try{
  const expected=planStructuralOperation({op:e.operation,scope:e.scope,records,structureRevision:e.operation.expectedStructureRevision,hasId:id=>records.some(b=>b.id===id)});
  const byId=new Map(expected.map(c=>[c.after.id,c]));
  return expected.length===e.changes.length&&e.changes.every(c=>equal(byId.get(c.after.id),c));
 }catch{return false;}
}
export function compareLocalStructure(evidence,page,scope){
 const e=readLocalStructure(evidence,scope,evidence?.pageId),op=e.operation;
 if(page?.page?.id!==e.pageId||page.visible!==true||page.writable!==true||!Array.isArray(page.blocks)||page.blocks.length>500||!rev(page.structureRevision))return freeze({state:"unavailable",canReplay:false});
 try{
  for(const b of page.blocks)record(canonical(b),scope,e.pageId);
 }catch{return freeze({state:"unavailable",canReplay:false});}
 if(new Set(page.blocks.map(b=>b.id)).size!==page.blocks.length)return freeze({state:"unavailable",canReplay:false});
 const before=new Map(op.expectedRevisions.map(r=>[r.id,r.revision])),after=new Map(before),blocks=new Map(page.blocks.map(b=>[b.id,b]));
 for(const c of e.changes)after.set(c.after.id,c.after.revision);
 const old=page.structureRevision===op.expectedStructureRevision&&vectorMatches(page.blocks,before)&&e.changes.every(c=>!c.before||equal(canonical(blocks.get(c.before.id)),c.before))&&matchesPlan(e,page.blocks.map(canonical));
 let current=page.structureRevision===op.expectedStructureRevision+(e.changes.length?1:0)&&vectorMatches(page.blocks,after)&&e.changes.every(c=>equal(canonical(blocks.get(c.after.id)),c.after)&&blocks.get(c.after.id).lastOperationId===op.operationId);
 if(current){
  const original=new Map(page.blocks.map(b=>[b.id,canonical(b)]));
  for(const c of e.changes){if(c.before)original.set(c.before.id,c.before);else original.delete(c.after.id);}
  current=matchesPlan(e,[...original.values()]);
 }
 // An unchanged base or no-op does not prove whether a request ran.
 // A superseded snapshot cannot establish a prior acknowledgement either.
 return freeze({state:current&&e.changes.length?"matchesApplied":old?"matchesBase":"different",canReplay:false});
}
