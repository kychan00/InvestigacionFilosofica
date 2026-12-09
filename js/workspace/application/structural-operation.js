import {allocateSparseRanks} from "../domain/sparse-ranks.js";
import {createBlockDocument} from "../domain/block-document.js";
import {validBlockId,isKnownBlock} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";
export const MAX_STRUCTURAL_CHANGES=16;
const fields={insert:["newId","type","beforeId"],move:["id","beforeId"],duplicate:["id","newId"],split:["id","newId","offset"],join:["id","followingId"],archive:["id"],restore:["id"],convertSlash:["id","type"]};
const ordinary=new Set(["paragraph","heading","list","quoteText","todo","divider"]);
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const validRev=n=>Number.isSafeInteger(n)&&n>=1;
export function validateStructuralOperation(op){
  if(!shape(op,["operationId","pageId","expectedStructureRevision","expectedRevisions","intent"])||!validBlockId(op.operationId)||!validBlockId(op.pageId)||!validRev(op.expectedStructureRevision)||!Array.isArray(op.expectedRevisions)||op.expectedRevisions.length>500)fail("INVALID","Operación estructural inválida.");
  const i=op.intent,keys=i&&Object.hasOwn(fields,i.kind)?fields[i.kind]:null;
  if(!keys||!shape(i,["kind",...keys]))fail("INVALID","Comando estructural inválido.");
  for(const k of keys){
    const v=i[k];
    if(k==="offset"){if(!Number.isSafeInteger(v)||v<0)fail("INVALID","Posición inválida.");}
    else if(k==="type"){if(!ordinary.has(v))fail("INVALID","Tipo no disponible.");}
    else if(!(k==="beforeId"&&v===null)&&!validBlockId(v))fail("INVALID","Identidad inválida.");
  }
  const seen=new Set();
  for(const e of op.expectedRevisions){if(!shape(e,["id","revision"])||!validBlockId(e.id)||!validRev(e.revision)||seen.has(e.id))fail("INVALID","Vector de revisiones inválido.");seen.add(e.id);}
  return op;
}
// The synthetic adapter deliberately checks the complete page revision vector.
// No claim that this read set or write cap fits production Firestore rule budgets.
export function planStructuralOperation({op,scope,records,structureRevision,hasId}){
  validateStructuralOperation(op);
  if(op.expectedStructureRevision!==structureRevision)fail("CONFLICT","La estructura cambió.");
  const expected=new Map(op.expectedRevisions.map(e=>[e.id,e.revision]));
  if(expected.size!==records.length||records.some(b=>expected.get(b.id)!==b.revision))fail("CONFLICT","La página cambió; conserve el borrador.");
  if(records.some(b=>!isKnownBlock(b)))fail("READ_ONLY","Documento de versión desconocida.");
  const i=op.intent;
  if(i.newId&&hasId(i.newId))fail("CONFLICT","Identidad de bloque ya utilizada.");
  const initial=records.map(({lastOperationId,updatedAt,...b})=>b);
  // Use the local model for semantic validation and desired order, not its
  // temporary ranks or counters. Actual revisions are checked above.
  const model=createBlockDocument({pageId:op.pageId,scope,initial:initial.map(b=>({...b,revision:1}))});
  try{
    switch(i.kind){
      case "insert":model.insert({id:i.newId,type:i.type,beforeId:i.beforeId});break;
      case "move":model.move(i.id,i.beforeId);break;
      case "duplicate":model.duplicate(i.id,i.newId);break;
      case "split":model.splitParagraph(i.id,i.newId,i.offset);break;
      case "join":model.joinParagraphs(i.id,i.followingId);break;
      case "archive":model.trash(i.id);break;
      case "restore":model.restore(i.id);break;
      case "convertSlash":model.convertSlash(i.id,i.type);break;
    }
  }catch{fail("INVALID","No se pudo aplicar la operación estructural.");}
  const before=new Map(initial.map(b=>[b.id,b])),changes=[];
  const order=model.active().map(b=>b.id);
  const oldOrder=initial.filter(b=>b.status==="active").sort((a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0)).map(b=>b.id);
  const target=["insert","duplicate","split"].includes(i.kind)?i.newId:["move","restore"].includes(i.kind)?i.id:null;
  let ranks=new Map();
  if(target&&!equal(order,oldOrder)){
    // A restored block can keep its prior rank if the stable order already fits.
    const old=before.get(target);
    const existingOrder=initial.filter(b=>b.status==="active"||b.id===target).sort((a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0)).map(b=>b.id);
    if(!(i.kind==="restore"&&old&&equal(existingOrder,order))){
      ranks=allocateSparseRanks({order,targetId:target,previousRanks:new Map(initial.map(b=>[b.id,b.rank])),maxWindow:MAX_STRUCTURAL_CHANGES});
      if(ranks===null)fail("LIMIT","No hay espacio para ordenar dentro del límite; no se aplicaron cambios.");
    }
  }
  for(const b of model.snapshot()){
    const old=before.get(b.id)??null;
    const candidate={...b,rank:ranks.get(b.id)??old?.rank??b.rank,revision:old?.revision??1};
    if(old&&equal(old,candidate))continue;
    if(old&&old.revision>=Number.MAX_SAFE_INTEGER)fail("INVALID","Revisión agotada.");
    changes.push(Object.freeze({before:old,after:Object.freeze({...candidate,revision:old?old.revision+1:1})}));
  }
  if(changes.length>MAX_STRUCTURAL_CHANGES)fail("LIMIT","Operación demasiado amplia; no se aplicó ningún cambio.");
  if(structureRevision>=Number.MAX_SAFE_INTEGER)fail("INVALID","Revisión estructural agotada.");
  return Object.freeze(changes);
}
