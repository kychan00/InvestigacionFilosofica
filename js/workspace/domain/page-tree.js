// Pure local page metadata model. No storage, identity/auth or editor payload.
export const MAX_PAGE_DEPTH = 8;
const GAP = 1024;
const MAX_LOCAL_PAGES = 500;
const idPattern = /^[A-Za-z0-9_-]{1,128}$/;
const validId = id => typeof id === "string" && idPattern.test(id);
function titleOf(value) {
  if(typeof value !== "string" || !value.trim() || value.trim().length > 240) throw new TypeError("Título de 1 a 240 caracteres requerido.");
  return value.trim();
}
function order(a,b){return a.rank-b.rank || (a.id<b.id?-1:a.id>b.id?1:0);}
function validate(records){
  if(!Array.isArray(records)||records.length>MAX_LOCAL_PAGES)throw new TypeError("Límite de páginas de la vista local.");
  const map=new Map();
  for(const p of records){
    if(!validId(p.id)||map.has(p.id)||!(p.parentPageId===null||validId(p.parentPageId))||
       !Number.isSafeInteger(p.rank)||p.rank<1||!["active","trashed"].includes(p.status)||
       !Number.isSafeInteger(p.revision)||p.revision<1)throw new TypeError("Página inválida.");
    map.set(p.id,Object.freeze({id:p.id,title:titleOf(p.title),parentPageId:p.parentPageId,rank:p.rank,status:p.status,revision:p.revision}));
  }
  for(const p of map.values()){
    let cursor=p,depth=0;const seen=new Set();
    while(cursor){
      if(seen.has(cursor.id)||++depth>MAX_PAGE_DEPTH)throw new Error("Ciclo o profundidad superior a ocho niveles.");
      seen.add(cursor.id);
      if(cursor.parentPageId===null)break;
      cursor=map.get(cursor.parentPageId);
      if(!cursor)throw new Error("Página superior inexistente.");
    }
  }
  return map;
}
export function createPageTree(initial=[]){
  let pages=validate(initial), structureRevision=1;
  const get=id=>pages.get(id)??null;
  function requirePage(id){const p=get(id);if(!p)throw new Error("Página no disponible.");return p;}
  function pathTo(id){
    const path=[];let p=requirePage(id);
    while(p){path.unshift(p);p=p.parentPageId===null?null:requirePage(p.parentPageId);}
    return path;
  }
  function visible(id){return pages.has(id)&&pathTo(id).every(p=>p.status==="active");}
  function children(parentPageId=null,{includeHidden=false}={}){
    return [...pages.values()].filter(p=>p.parentPageId===parentPageId&&(includeHidden||visible(p.id))).sort(order);
  }
  function commit(next,structural){
    const validated=validate([...next.values()]);
    pages=validated;if(structural)structureRevision++;
  }
  function patch(next,id,changes){
    const p=next.get(id);next.set(id,{...p,...changes,revision:p.revision+1});
  }
  function requireActive(id){const p=requirePage(id);if(!visible(id))throw new Error("La página está en la papelera.");return p;}
  function requireParent(id){if(id!==null)requireActive(id);}
  // rank allocation touches only siblings in the in-memory model. No transaction promise.
  function place(next,id,parent,beforeId=null){
    const siblings=[...next.values()].filter(p=>p.id!==id&&p.parentPageId===parent).sort(order);
    let index=beforeId===null?siblings.length:siblings.findIndex(p=>p.id===beforeId&&p.status==="active");
    if(index<0)throw new Error("Posición no disponible.");
    const lo=index?siblings[index-1].rank:0,hi=index<siblings.length?siblings[index].rank:lo+GAP;
    let rank=index===siblings.length?lo+GAP:lo+Math.floor((hi-lo)/2);
    if(!Number.isSafeInteger(rank)||rank<=lo||(index<siblings.length&&rank>=hi)){
      siblings.splice(index,0,next.get(id));
      siblings.forEach((p,i)=>{const r=(i+1)*GAP;if(p.id===id)rank=r;else if(p.rank!==r)patch(next,p.id,{rank:r});});
    }
    const p=next.get(id);
    next.set(id,{...p,parentPageId:parent,rank});
  }
  function create({id,title,parentPageId=null,beforeId=null}){
    if(!validId(id)||pages.has(id))throw new Error("Identificador inválido o duplicado.");
    requireParent(parentPageId);
    const next=new Map(pages);
    next.set(id,{id,title:titleOf(title),parentPageId,rank:1,status:"active",revision:1});
    place(next,id,parentPageId,beforeId);commit(next,true);return get(id);
  }
  function rename(id,title){
    const p=requireActive(id),name=titleOf(title);
    if(p.title===name)return p;
    const next=new Map(pages);patch(next,id,{title:name});commit(next,false);return get(id);
  }
  function move(id,parentPageId=null,beforeId=null){
    const p=requireActive(id);requireParent(parentPageId);
    if(parentPageId===id||beforeId===id)throw new Error("Posición inválida.");
    if(parentPageId!==null&&pathTo(parentPageId).some(a=>a.id===id))throw new Error("No se puede mover a una subpágina propia.");
    const next=new Map(pages);place(next,id,parentPageId,beforeId);
    const moved=next.get(id);
    if(moved.parentPageId!==p.parentPageId||moved.rank!==p.rank)patch(next,id,{});
    commit(next,true);return get(id);
  }
  function duplicate(id,newId){
    const p=requireActive(id);
    // Metadata only; block cloning is a separate future contract.
    const suffix=" (copia)";
    return create({id:newId,title:p.title.slice(0,240-suffix.length)+suffix,parentPageId:p.parentPageId});
  }
  function trash(id){
    requireActive(id);const next=new Map(pages);patch(next,id,{status:"trashed"});commit(next,true);return get(id);
  }
  function restore(id){
    const p=requirePage(id);if(p.status!=="trashed")throw new Error("La página no está archivada directamente.");
    requireParent(p.parentPageId);
    const next=new Map(pages);patch(next,id,{status:"active"});commit(next,true);return get(id);
  }
  function trashRoots(){
    return [...pages.values()].filter(p=>p.status==="trashed"&&pathTo(p.id).slice(0,-1).every(a=>a.status==="active")).sort(order);
  }
  return Object.freeze({get,visible,pathTo,children,create,rename,move,duplicate,trash,restore,trashRoots,
    snapshot:()=>Object.freeze([...pages.values()].sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0)),
    get structureRevision(){return structureRevision;}});
}
