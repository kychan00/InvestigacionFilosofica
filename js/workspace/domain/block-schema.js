import {validateNotebookCitationEvidence} from "./notebook-citation-evidence.js";
// Canonical JSON, independent of any editor or persistence adapter.
export const BLOCK_TYPES=Object.freeze(["paragraph","heading","list","quoteText","divider","todo","pageRef","workRef","noteRef","citationRef"]);
export const BLOCK_BYTES=32768;
export const validBlockId=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(v);
const plain=v=>v!==null&&typeof v==="object"&&(Object.getPrototypeOf(v)===Object.prototype||Object.getPrototypeOf(v)===null);
const fail=()=>{throw new TypeError("Contenido de bloque inválido.");};
function shape(v,required,optional=[]){
  if(!plain(v)||required.some(k=>!Object.hasOwn(v,k))||Object.keys(v).some(k=>!required.includes(k)&&!optional.includes(k)))fail();
}
function str(v,max=32768,nonempty=false){if(typeof v!=="string"||v.length>max||(nonempty&&!v.trim()))fail();return v;}
function jsonCopy(value,depth=0){
  if(depth>24)fail();
  if(value===null||typeof value==="boolean"||typeof value==="string")return value;
  if(typeof value==="number"&&Number.isFinite(value))return value;
  if(Array.isArray(value)){if(value.length>4096)fail();return value.map(v=>jsonCopy(v,depth+1));}
  if(!plain(value))fail();
  const out=Object.create(null);
  for(const k of Object.keys(value)){if(["__proto__","constructor","prototype"].includes(k))fail();out[k]=jsonCopy(value[k],depth+1);}
  return out;
}
function freeze(v){if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;}
function httpLink(v){
  str(v,2048,true);
  if(!/^https?:\/\//i.test(v)||/[\u0000-\u0020\u007f\\]/u.test(v))fail();
  const u=new URL(v);if(!["http:","https:"].includes(u.protocol)||u.username||u.password)fail();
}
function content(v){
  if(!Array.isArray(v)||v.length>1024)fail();
  for(const s of v){
    shape(s,["text"],["marks"]);str(s.text);
    if(s.marks!==undefined){
      if(!Array.isArray(s.marks)||s.marks.length>8)fail();
      const seen=new Set();
      for(const m of s.marks){
        shape(m,["type"],["href"]);
        if(!["bold","italic","underline","strike","code","link","subscript","superscript"].includes(m.type)||seen.has(m.type))fail();
        seen.add(m.type);
        if(m.type==="link")httpLink(m.href);else if(Object.hasOwn(m,"href"))fail();
      }
      if(seen.has("subscript")&&seen.has("superscript"))fail();
    }
  }
}
export function validateScope(scope){
  shape(scope,["scopeKind"],["projectId"]);
  if(scope.scopeKind==="personal"){if(Object.hasOwn(scope,"projectId"))fail();}
  else if(scope.scopeKind!=="project"||!validBlockId(scope.projectId))fail();
  return scope;
}
function ref(v,kinds,scope){
  shape(v,["kind","scopeKind","id"],["projectId"]);
  if(!kinds.includes(v.kind)||!validBlockId(v.id))fail();
  if(["workLibrary","bibliography"].includes(v.kind)){
    if(v.scopeKind!=="library"||Object.hasOwn(v,"projectId"))fail();
  }else{
    validateScope(Object.fromEntries(Object.entries(v).filter(([k])=>k==="scopeKind"||k==="projectId")));
    if(v.scopeKind!==scope.scopeKind||v.projectId!==scope.projectId)fail();
    if(["note","workProject"].includes(v.kind)&&v.scopeKind!=="project")fail();
  }
}
function items(v,depth=1){
  if(depth>4||!Array.isArray(v)||v.length>100)fail();
  for(const i of v){shape(i,["content"],["children"]);content(i.content);if(i.children!==undefined)items(i.children,depth+1);}
}
// isKnownBlock continues to mean supported by the writable V1 runtime.
// v2 is recognized for evidence validation and read-only presentation
// only, until every insertion/structure/codec/rules/import path is ready.
export function isNotebookCitationBlock(block){return block?.type==="citationRef"&&block.typeVersion===2;}
export function isKnownBlock(block){return block.typeVersion===1&&BLOCK_TYPES.includes(block.type);}
export function validatePayload(type,typeVersion,payload,scope){
  validateScope(scope);
  if(typeof type!=="string"||!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(type)||!Number.isSafeInteger(typeVersion)||typeVersion<1||!plain(payload))fail();
  const p=jsonCopy(payload);
  if(new TextEncoder().encode(JSON.stringify(p)).length>BLOCK_BYTES)throw new RangeError("El bloque supera 32 KiB.");
  if(isNotebookCitationBlock({type,typeVersion}))return validateNotebookCitationEvidence(p,scope,{validateRef:ref,maxBytes:BLOCK_BYTES});
  if(!isKnownBlock({type,typeVersion}))return freeze(p);
  switch(type){
    case "paragraph":shape(p,["content"],["semanticRole"]);content(p.content);
      if(p.semanticRole!==undefined&&!["reflection","hypothesis","question","paraphrase","objection","synthesis"].includes(p.semanticRole))fail();break;
    case "heading":shape(p,["level","content"]);if(![1,2,3].includes(p.level))fail();content(p.content);break;
    case "list":shape(p,["kind","items"]);if(!["bullet","ordered"].includes(p.kind))fail();items(p.items);break;
    case "quoteText":shape(p,["content"],["attribution"]);content(p.content);if(p.attribution!==undefined)str(p.attribution,1000);break;
    case "divider":shape(p,[]);break;
    case "todo":shape(p,["content","checked"]);content(p.content);if(typeof p.checked!=="boolean")fail();break;
    case "pageRef":shape(p,["ref"]);ref(p.ref,["page"],scope);break;
    case "workRef":shape(p,["ref"]);ref(p.ref,["workLibrary","workProject","bibliography"],scope);break;
    case "noteRef":shape(p,["ref"]);ref(p.ref,["note"],scope);break;
    case "citationRef":
      shape(p,["literal","sourceRef","edition","locator"],["noteRef","noteRevision"]);
      str(p.literal,32768,true);ref(p.sourceRef,["workLibrary","workProject","bibliography"],scope);
      shape(p.edition,["title"],["author","year","publisher","identifier"]);str(p.edition.title,1000,true);
      for(const k of ["author","year","publisher","identifier"])if(p.edition[k]!==undefined)str(p.edition[k],1000,true);
      shape(p.locator,["kind","value"]);if(!["page","paragraph","section","other"].includes(p.locator.kind))fail();str(p.locator.value,500,true);
      if(p.noteRef!==undefined)ref(p.noteRef,["note"],scope);
      if(p.noteRevision!==undefined&&(!p.noteRef||!Number.isSafeInteger(p.noteRevision)||p.noteRevision<1))fail();
      break;
  }
  return freeze(p);
}
export const textContent=text=>[{text:str(text)}];
export function emptyPayload(type){
  switch(type){
    case "paragraph":case "quoteText":return {content:[]};
    case "heading":return {level:2,content:[]};
    case "list":return {kind:"bullet",items:[{content:[]}]};
    case "todo":return {content:[],checked:false};
    case "divider":return {};
    default:throw new Error("Seleccione una referencia existente; no se crea una fuente ficticia.");
  }
}
