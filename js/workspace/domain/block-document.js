import { validBlockId, validateScope, validatePayload, isKnownBlock, textContent, emptyPayload } from "./block-schema.js";
const MAX_RECORDS=500; // local ceiling includes trash, no silent eviction
const GAP=1024;
const ordered=(a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0);
const nextRev=n=>{if(n>=Number.MAX_SAFE_INTEGER)throw new RangeError("Revisión agotada.");return n+1;};
const atomicType=t=>["pageRef","workRef","noteRef","citationRef"].includes(t);
export function createBlockDocument({pageId,scope,initial=[]}){
  if(!validBlockId(pageId))throw new TypeError("Página inválida.");
  const owner=Object.freeze({...validateScope(scope)});
  let records=new Map(),structureRevision=1;
  function normalize(b){
    if(!b||!validBlockId(b.id)||b.pageId!==pageId||!Number.isSafeInteger(b.rank)||b.rank<1||
      !Number.isSafeInteger(b.revision)||b.revision<1||b.schemaVersion!==1||!["active","trashed"].includes(b.status))throw new TypeError("Registro de bloque inválido.");
    if(Object.keys(b).some(k=>!["id","pageId","rank","revision","schemaVersion","status","type","typeVersion","payload"].includes(k)))throw new TypeError("Campos de registro no soportados.");
    return Object.freeze({...b,payload:validatePayload(b.type,b.typeVersion,b.payload,owner)});
  }
  function commit(candidate,structural=false){
    if(candidate.size>MAX_RECORDS)throw new RangeError("Límite local de bloques alcanzado; no se eliminó contenido.");
    const checked=new Map();
    for(const b of candidate.values()){const n=normalize(b);if(checked.has(n.id))throw new Error("ID duplicado.");checked.set(n.id,n);}
    const revision=structural?nextRev(structureRevision):structureRevision;
    records=checked;structureRevision=revision;
  }
  if(!Array.isArray(initial)||new Set(initial.map(b=>b?.id)).size!==initial.length)throw new TypeError("Registros duplicados.");
  commit(new Map(initial.map(b=>[b.id,b])));
  const get=id=>records.get(id)??null;
  const active=()=>[...records.values()].filter(b=>b.status==="active").sort(ordered);
  const readOnly=()=>[...records.values()].some(b=>!isKnownBlock(b));
  function writable(){if(readOnly())throw new Error("Documento de versión desconocida: solo lectura.");}
  function requireActive(id){const b=get(id);if(!b||b.status!=="active")throw new Error("Bloque no disponible.");return b;}
  function assertNew(id){if(!validBlockId(id)||records.has(id))throw new Error("ID de bloque inválido o duplicado.");}
  function patch(map,id,changes){const b=map.get(id);map.set(id,{...b,...changes,revision:nextRev(b.revision)});}
  // Local prototype renumbers active siblings. Remote transactional rank allocation is phase 04.
  function ranks(map,ids,newIds=new Set()){
    ids.forEach((id,i)=>{const rank=(i+1)*GAP,b=map.get(id);if(rank!==b.rank){if(newIds.has(id))map.set(id,{...b,rank});else patch(map,id,{rank});}});
  }
  function insertAt(map,ids,id,beforeId){
    const i=beforeId===null?ids.length:ids.indexOf(beforeId);
    if(i<0)throw new Error("Posición no disponible.");ids.splice(i,0,id);return ids;
  }
  function make(id,type,payload){return {id,pageId,type,typeVersion:1,schemaVersion:1,revision:1,status:"active",rank:1,payload};}
  function insert({id,type="paragraph",payload,beforeId=null}){
    writable();assertNew(id);if(!isKnownBlock({type,typeVersion:1}))throw new TypeError("Tipo no disponible.");
    const next=new Map(records);next.set(id,make(id,type,payload===undefined?emptyPayload(type):payload));
    ranks(next,insertAt(next,active().map(b=>b.id),id,beforeId),new Set([id]));commit(next,true);return get(id);
  }
  function update(id,payload){
    writable();const b=requireActive(id);
    if(atomicType(b.type))throw new Error("Las referencias y capturas son atómicas; no se reescriben aquí.");
    const next=new Map(records);patch(next,id,{payload});commit(next);return get(id);
  }
  function move(id,beforeId=null){
    writable();requireActive(id);if(id===beforeId)throw new Error("Posición inválida.");
    const next=new Map(records);ranks(next,insertAt(next,active().map(b=>b.id).filter(x=>x!==id),id,beforeId));commit(next,true);return get(id);
  }
  function duplicate(id,newId){
    writable();const b=requireActive(id);const ids=active().map(x=>x.id);
    return insert({id:newId,type:b.type,payload:b.payload,beforeId:ids[ids.indexOf(id)+1]??null});
  }
  function trash(id){writable();requireActive(id);const next=new Map(records);patch(next,id,{status:"trashed"});commit(next,true);return get(id);}
  function restore(id){writable();const b=get(id);if(!b||b.status!=="trashed")throw new Error("Bloque no archivado.");
    const next=new Map(records);patch(next,id,{status:"active"});ranks(next,[...next.values()].filter(x=>x.status==="active").sort(ordered).map(x=>x.id));commit(next,true);return get(id);}
  function splitParagraph(id,newId,offset){
    writable();assertNew(newId);const b=requireActive(id);
    if(b.type!=="paragraph"||!Number.isSafeInteger(offset)||offset<0)throw new Error("División no compatible.");
    const length=b.payload.content.reduce((n,s)=>n+s.text.length,0);
    if(offset>length)throw new Error("Posición inválida.");
    const left=[],right=[];let remaining=offset;
    for(const s of b.payload.content){
      const cut=Math.min(remaining,s.text.length);
      // Never split a UTF-16 surrogate pair.
      if(cut>0&&cut<s.text.length&&/[\uD800-\uDBFF]/.test(s.text[cut-1])&&/[\uDC00-\uDFFF]/.test(s.text[cut]))throw new Error("Posición Unicode inválida.");
      if(cut>0)left.push({...s,text:s.text.slice(0,cut)});
      if(cut<s.text.length)right.push({...s,text:s.text.slice(cut)});
      remaining-=cut;
    }
    const next=new Map(records);patch(next,id,{payload:{...b.payload,content:left}});
    next.set(newId,make(newId,"paragraph",{...b.payload,content:right}));
    const ids=active().map(x=>x.id);ids.splice(ids.indexOf(id)+1,0,newId);
    ranks(next,ids,new Set([newId]));commit(next,true);return [get(id),get(newId)];
  }
  function joinParagraphs(id,followingId){
    writable();const a=requireActive(id),b=requireActive(followingId),ids=active().map(x=>x.id);
    if(a.type!=="paragraph"||b.type!=="paragraph"||ids[ids.indexOf(id)+1]!==followingId||a.payload.semanticRole!==b.payload.semanticRole)throw new Error("Unión no compatible.");
    const next=new Map(records);patch(next,id,{payload:{...a.payload,content:[...a.payload.content,...b.payload.content]}});patch(next,followingId,{status:"trashed"});commit(next,true);return get(id);
  }
  return Object.freeze({pageId,scope:owner,get,active,insert,update,move,duplicate,trash,restore,splitParagraph,joinParagraphs,
    get readOnly(){return readOnly();},get structureRevision(){return structureRevision;},
    snapshot:()=>Object.freeze([...records.values()].sort(ordered))});
}
export function createDocumentFromOutline({pageId,scope,outline=[],allocateId}){
  if(!Array.isArray(outline)||typeof allocateId!=="function")throw new TypeError("Esquema inválido.");
  const initial=outline.map((title,i)=>({id:allocateId(),pageId,rank:(i+1)*GAP,revision:1,schemaVersion:1,status:"active",type:"heading",typeVersion:1,payload:{level:2,content:textContent(title)}}));
  return createBlockDocument({pageId,scope,initial});
}
