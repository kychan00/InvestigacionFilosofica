import {validBlockId,validateScope} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
export const EDITOR_CANDIDATE_BYTES=64*1024;
const bytes=s=>new TextEncoder().encode(s).length;
const shape=(v,keys)=>v&&typeof v==="object"&&!Array.isArray(v)&&Object.keys(v).length===keys.length&&keys.every(k=>Object.hasOwn(v,k));
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const sources=new Set(["composition","rejected"]);
function checkSize(value){if(bytes(JSON.stringify(value))>EDITOR_CANDIDATE_BYTES)fail("LIMIT","Evidencia de edición demasiado grande; copie el candidato original.");}
export function readLocalEditorCandidate(value,scope,pageId){
 validateScope(scope);
 if(!shape(value,["schemaVersion","kind","scope","pageId","source","fragments","compositionText"])||value.schemaVersion!==1||value.kind!=="editorCandidate"||!validBlockId(pageId)||value.pageId!==pageId||!equal(value.scope,scope)||!sources.has(value.source)||!Array.isArray(value.fragments)||value.fragments.length>500||!(value.compositionText===null||typeof value.compositionText==="string")||value.source==="rejected"&&value.compositionText!==null)fail("INVALID","Evidencia de edición incompatible.");
 for(const f of value.fragments){
  if(!shape(f,["blockId","text"])||!(f.blockId===null||validBlockId(f.blockId))||typeof f.text!=="string"||!f.text.length)fail("INVALID","Fragmento de recuperación inválido.");
 }
 if(!value.fragments.length&&!value.compositionText)fail("INVALID","No hay texto recuperable.");
 checkSize(value);
 return freeze(JSON.parse(JSON.stringify(value)));
}
function nodes(doc){
 if(doc?.type!=="doc"||!Array.isArray(doc.content)||doc.content.length>500)fail("LIMIT","Candidato fuera del límite; copie el original.");
 return doc.content;
}
// Extract only text from changed top-level nodes. Never persist raw rich
// JSON, attributes, URLs, HTML, unchanged document blocks or selection.
function plain(node){
 const stack=[node],parts=[];let visited=0,length=0;
 while(stack.length){
  const n=stack.pop();
  if(!n||typeof n!=="object"||++visited>8192)fail("LIMIT","Candidato demasiado complejo; copie el original.");
  if(n.type==="text"&&typeof n.text==="string"){
   length+=bytes(n.text);if(length>EDITOR_CANDIDATE_BYTES)fail("LIMIT","Candidato demasiado grande; copie el original.");
   parts.push(n.text);
  }
  if(Array.isArray(n.content)){
   if(n.content.length+stack.length>8192)fail("LIMIT","Candidato demasiado complejo; copie el original.");
   for(let i=n.content.length-1;i>=0;i--)stack.push(n.content[i]);
  }
 }
 return parts.join("");
}
export function prepareLocalEditorCandidate({scope,pageId,source,baseJson,candidateJson,compositionText=null}){
 const base=nodes(baseJson),current=nodes(candidateJson),byId=new Map();
 for(const n of base){const id=n?.attrs?.blockId;if(validBlockId(id)){if(byId.has(id))fail("INVALID","Base duplicada.");byId.set(id,n);}}
 const fragments=[];let size=0;
 for(const n of current){
  const id=validBlockId(n?.attrs?.blockId)?n.attrs.blockId:null;
  if(id!==null&&byId.has(id)&&equal(byId.get(id),n))continue;
  const text=plain(n);if(!text)continue;
  size+=bytes(text);if(size>EDITOR_CANDIDATE_BYTES)fail("LIMIT","Candidato demasiado grande; copie el original.");
  fragments.push({blockId:id,text});
 }
 if(!fragments.length&&!compositionText)return null;
 return readLocalEditorCandidate({schemaVersion:1,kind:"editorCandidate",scope,pageId,source,fragments,compositionText},scope,pageId);
}
