import {createPageTree} from "../domain/page-tree.js";
import {createDocumentFromOutline} from "../domain/block-document.js";
import {allocateSparseRanks} from "../domain/sparse-ranks.js";
import {validBlockId} from "../domain/block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "./workspace-repository-contract.js";
export const MAX_PAGE_MUTATION_RECORDS=16;
const fields={create:["id","title","parentPageId","beforeId","templateId","icon","blockIds"],rename:["id","title"],move:["id","parentPageId","beforeId"],favorite:["id","favorite"],icon:["id","icon"],archive:["id"],restore:["id"]};
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&[Object.prototype,null].includes(Object.getPrototypeOf(v))&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const order=(a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0);
export function validatePageTreeOperation(op){
  if(!shape(op,["operationId","expectedTreeRevision","intent"])||!validBlockId(op.operationId)||!Number.isSafeInteger(op.expectedTreeRevision)||op.expectedTreeRevision<1)fail("INVALID","Operación de páginas inválida.");
  const i=op.intent,keys=i&&Object.hasOwn(fields,i.kind)?fields[i.kind]:null;
  if(!keys||!shape(i,["kind",...keys])||!validBlockId(i.id))fail("INVALID","Comando de páginas inválido.");
  for(const k of ["parentPageId","beforeId"])if(Object.hasOwn(i,k)&&i[k]!==null&&!validBlockId(i[k]))fail("INVALID","Posición inválida.");
  if(Object.hasOwn(i,"title")&&(typeof i.title!=="string"||!i.title.trim()||i.title.trim().length>240))fail("INVALID","Título inválido.");
  if(Object.hasOwn(i,"favorite")&&typeof i.favorite!=="boolean")fail("INVALID","Favorito inválido.");
  for(const k of ["templateId","icon"])if(Object.hasOwn(i,k)&&!validBlockId(i[k]))fail("INVALID","Plantilla o icono inválido.");
  if(i.kind==="create"&&(!Array.isArray(i.blockIds)||i.blockIds.length>32||!i.blockIds.every(validBlockId)||new Set(i.blockIds).size!==i.blockIds.length))fail("INVALID","Identidades de bloques inválidas.");
  return op;
}
export function planPageTreeOperation({op,scope,pages,treeRevision,hasBlockId}){
  validatePageTreeOperation(op);
  if(op.expectedTreeRevision!==treeRevision)fail("CONFLICT","El árbol de páginas cambió.");
  const i=op.intent,initial=pages.snapshot(),old=new Map(initial.map(p=>[p.id,p]));
  const candidate=createPageTree(initial.map(p=>({...p,revision:1})));
  let blocks=[];
  try{
    switch(i.kind){
      case "create":{
        if(candidate.get(i.id))fail("CONFLICT","Identidad de página ya utilizada.");
        const page=candidate.create({id:i.id,title:i.title,parentPageId:i.parentPageId,beforeId:i.beforeId,templateId:i.templateId,icon:i.icon});
        if(i.blockIds.length!==page.outline.length||i.blockIds.some(hasBlockId))fail("INVALID","Identidades de plantilla incompletas o utilizadas.");
        let n=0;blocks=createDocumentFromOutline({pageId:i.id,scope,outline:page.outline,allocateId:()=>i.blockIds[n++]}).snapshot();break;
      }
      case "rename":candidate.rename(i.id,i.title);break;
      case "move":candidate.move(i.id,i.parentPageId,i.beforeId);break;
      case "favorite":candidate.customize(i.id,{favorite:i.favorite});break;
      case "icon":candidate.customize(i.id,{icon:i.icon});break;
      case "archive":candidate.trash(i.id);break;
      case "restore":candidate.restore(i.id);break;
    }
  }catch(e){if(e?.code)throw e;fail("INVALID","No se pudo aplicar la operación de páginas.");}
  let ranks=new Map();
  if(["create","move"].includes(i.kind)){
    const next=candidate.get(i.id);
    const desired=candidate.children(next.parentPageId,{includeHidden:true}).map(p=>p.id);
    const previous=initial.filter(p=>p.parentPageId===next.parentPageId).sort(order).map(p=>p.id);
    if(!equal(desired,previous)||old.get(i.id)?.parentPageId!==next.parentPageId){
      ranks=allocateSparseRanks({order:desired,targetId:i.id,previousRanks:new Map(initial.map(p=>[p.id,p.rank])),maxWindow:MAX_PAGE_MUTATION_RECORDS});
      if(ranks===null)fail("LIMIT","No hay espacio para ordenar sin exceder el límite.");
    }
  }
  const changed=[];
  const nextPages=candidate.snapshot().map(p=>{
    const before=old.get(p.id);
    const next={...p,rank:ranks.get(p.id)??before?.rank??p.rank,revision:before?.revision??1};
    if(before&&equal(before,next))return before;
    if(before&&before.revision>=Number.MAX_SAFE_INTEGER)fail("INVALID","Revisión agotada.");
    const after=Object.freeze({...next,revision:before?before.revision+1:1});
    changed.push(after);return after;
  });
  if(changed.length+blocks.length>MAX_PAGE_MUTATION_RECORDS)fail("LIMIT","Operación de páginas demasiado amplia; no se aplicaron cambios.");
  if(changed.length&&treeRevision>=Number.MAX_SAFE_INTEGER)fail("INVALID","Revisión del árbol agotada.");
  return Object.freeze({pages:createPageTree(nextPages),changed:Object.freeze(changed),blocks:Object.freeze(blocks)});
}
