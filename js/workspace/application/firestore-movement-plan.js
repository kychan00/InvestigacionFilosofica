import {createPageTree} from "../domain/page-tree.js";
import {createBlockDocument} from "../domain/block-document.js";
import {validatePageTreeOperation,planPageTreeOperation} from "./page-tree-operation.js";
import {validateStructuralOperation,planStructuralOperation} from "./structural-operation.js";
import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,decodeBlockRecord} from "./firestore-record-codec.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";

const exact=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const order=(a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0);
const omit=(v,keys)=>Object.fromEntries(Object.entries(v).filter(([k])=>!keys.includes(k)));
function desiredOrder(ids,id,beforeId){
  const result=ids.filter(x=>x!==id);
  const index=beforeId===null?result.length:result.indexOf(beforeId);
  if(index<0||beforeId===id)fail("INVALID","Posición de destino inválida.");
  result.splice(index,0,id);return result;
}
function observe({actor,scope,operation,observation,blockMove}){
  if(!actor||actor.emailVerified!==true)fail("UNAUTHENTICATED","Identidad verificada requerida.");
  const path=(collection,id)=>workspaceDocumentPath(actor.uid,scope,collection,id);
  const rootPath=path("wsPages",operation.operationId).slice(0,-2);
  const keys=["root","pages","complete",...(blockMove?["blocks","completeBlocks"]:[])];
  if(!exact(observation,keys)||observation.complete!==true||!Array.isArray(observation.pages)||observation.pages.length>500)fail("INVALID","Inventario de páginas incompleto.");
  const root=decodeWorkspaceRoot(scope,observation.root);
  if(!root.writable)fail("READ_ONLY","Ámbito no editable.");
  const decoded=observation.pages.map(p=>{
    if(!exact(p,["id","data"]))fail("INVALID","Observación de página inválida.");
    path("wsPages",p.id);return decodePageRecord(p.id,p.data);
  });
  const pages=createPageTree(decoded.map(d=>d.record));
  return {path,rootPath,root,pages,decoded};
}
const write=(path,fields)=>({method:"update",path,fields,serverTimestampFields:["updatedAt"]});
const result=(kind,scope,op,writes,details)=>freeze({protocol:"trusted-movement-v1",kind,scope:{...scope},operationId:op.operationId,
  authorized:false,clientRulesSupported:false,requiresSingleTransaction:true,noOp:writes.length===0,writes,...details});
// All observations are trusted-executor transaction reads, never accepted
// from a browser. The pure compiler cannot authenticate or commit anything.
export function planFirestorePageMovement({actor,scope,operation,observation}){
  validatePageTreeOperation(operation);
  const i=operation.intent;
  if(i.kind!=="move")fail("INVALID","Solo movimiento de página.");
  const {path,rootPath,root,pages}=observe({actor,scope,operation,observation,blockMove:false});
  if(root.treeRevision!==operation.expectedTreeRevision)fail("CONFLICT","El árbol cambió.");
  if(root.lastTreeOperationId===operation.operationId)fail("CONFLICT","Operación ya utilizada; requiere reconciliación.");
  if(!pages.get(i.id)||!pages.visible(i.id))fail("NOT_FOUND","Página no disponible.");
  path("wsPages",i.id);
  const old=pages.snapshot(),before=new Map(old.map(p=>[p.id,p]));
  const plan=planPageTreeOperation({op:operation,scope,pages,treeRevision:root.treeRevision,hasBlockId:()=>true});
  if(plan.blocks.length)fail("INVALID","Un movimiento no crea bloques.");
  const desired=desiredOrder(pages.children(i.parentPageId,{includeHidden:true}).map(p=>p.id),i.id,i.beforeId);
  if(!equal(plan.pages.children(i.parentPageId,{includeHidden:true}).map(p=>p.id),desired))fail("INVALID","El orden planificado no coincide con el solicitado.");
  const changed=plan.changed.map(p=>{
    const prev=before.get(p.id);
    if(!prev||p.revision!==prev.revision+1||!equal(omit(prev,["rank","parentPageId","revision"]),omit(p,["rank","parentPageId","revision"]))||
      (p.id!==i.id&&p.parentPageId!==prev.parentPageId))fail("INVALID","Movimiento alteraría datos ajenos a la posición.");
    return write(path("wsPages",p.id),{rank:p.rank,parentPageId:p.parentPageId,revision:p.revision});
  });
  const writes=changed.length?[write(rootPath,{treeRevision:root.treeRevision+1,lastTreeOperationId:operation.operationId,lastTreePageId:i.id}),...changed]:[];
  return result("page",scope,operation,writes,{pageId:i.id,expectedTreeRevision:root.treeRevision,treeRevision:root.treeRevision+(changed.length?1:0),changedIds:plan.changed.map(p=>p.id)});
}
export function planFirestoreBlockMovement({actor,scope,operation,observation}){
  validateStructuralOperation(operation);
  const i=operation.intent;
  if(i.kind!=="move")fail("INVALID","Solo movimiento de bloque dentro de su página.");
  const {path,root,pages,decoded}=observe({actor,scope,operation,observation,blockMove:true});
  if(!pages.get(operation.pageId)||!pages.visible(operation.pageId))fail("NOT_FOUND","Página no disponible.");
  if(observation.completeBlocks!==true||!Array.isArray(observation.blocks)||observation.blocks.length>500)fail("INVALID","Inventario de bloques incompleto.");
  const page=decoded.find(p=>p.record.id===operation.pageId),meta=page.metadata;
  if(meta.structureRevision!==operation.expectedStructureRevision)fail("CONFLICT","La estructura cambió.");
  if(meta.lastStructureOperationId===operation.operationId)fail("CONFLICT","Operación ya utilizada; requiere reconciliación.");
  const all=observation.blocks.map(b=>{
    if(!exact(b,["id","data"]))fail("INVALID","Observación de bloque inválida.");
    path("wsBlocks",b.id);
    const d=decodeBlockRecord(b.id,b.data,scope);
    if(d.record.pageId!==operation.pageId)fail("INVALID","Bloque de otra página.");
    return d;
  });
  if(all.some(d=>d.metadata.lastOperationId===operation.operationId))fail("CONFLICT","Identidad operacional ya utilizada.");
  const model=createBlockDocument({pageId:operation.pageId,scope,initial:all.map(d=>d.record)});
  const records=model.snapshot(),target=model.get(i.id);
  if(!target||target.status!=="active")fail("NOT_FOUND","Bloque no disponible.");
  const changes=planStructuralOperation({op:operation,scope,records,structureRevision:meta.structureRevision,hasId:()=>true});
  const replacements=new Map(changes.map(c=>[c.after.id,c.after]));
  const desired=desiredOrder(model.active().map(b=>b.id),i.id,i.beforeId);
  const actual=records.map(b=>replacements.get(b.id)??b).filter(b=>b.status==="active").sort(order).map(b=>b.id);
  if(!equal(actual,desired))fail("INVALID","El orden planificado no coincide con el solicitado.");
  const changed=changes.map(({before,after})=>{
    if(!before||after.revision!==before.revision+1||!equal(omit(before,["rank","revision"]),omit(after,["rank","revision"])))fail("INVALID","Movimiento alteraría contenido o identidad.");
    return write(path("wsBlocks",after.id),{rank:after.rank,revision:after.revision,lastOperationId:operation.operationId,lastOperationKind:"structure"});
  });
  const writes=changed.length?[write(path("wsPages",operation.pageId),{structureRevision:meta.structureRevision+1,lastStructureOperationId:operation.operationId,lastStructureBlockId:i.id}),...changed]:[];
  return result("block",scope,operation,writes,{pageId:operation.pageId,observedTreeRevision:root.treeRevision,expectedStructureRevision:meta.structureRevision,structureRevision:meta.structureRevision+(changed.length?1:0),changedIds:changes.map(c=>c.after.id)});
}

export function planFirestorePageMetadata({actor,scope,operation,observation}){
  validatePageTreeOperation(operation);
  const i=operation.intent,fields={rename:"title",favorite:"favorite",icon:"icon",archive:"status",restore:"status"};
  if(!Object.hasOwn(fields,i.kind))fail("INVALID","Comando de metadatos incompatible.");
  const {path,rootPath,root,pages}=observe({actor,scope,operation,observation,blockMove:false});
  if(root.treeRevision!==operation.expectedTreeRevision||root.lastTreeOperationId===operation.operationId)fail("CONFLICT","El árbol cambió.");
  const prev=pages.get(i.id);
  if(!prev)fail("NOT_FOUND","Página no disponible.");
  const p=planPageTreeOperation({op:operation,scope,pages,treeRevision:root.treeRevision,hasBlockId:()=>true});
  if(p.blocks.length||p.changed.length>1)fail("INVALID","Cambio de metadatos incompatible.");
  const next=p.changed[0],field=fields[i.kind];
  if(next&&(next.id!==i.id||next.revision!==prev.revision+1||!equal(omit(prev,[field,"revision"]),omit(next,[field,"revision"]))))fail("INVALID","Cambio de metadatos fuera de alcance.");
  const writes=next?[write(rootPath,{treeRevision:root.treeRevision+1,lastTreeOperationId:operation.operationId,lastTreePageId:i.id}),write(path("wsPages",i.id),{[field]:next[field],revision:next.revision})]:[];
  return result("metadata",scope,operation,writes,{pageId:i.id,expectedTreeRevision:root.treeRevision,treeRevision:root.treeRevision+(next?1:0),changedIds:next?[i.id]:[]});
}
