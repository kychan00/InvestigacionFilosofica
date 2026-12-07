import {validateScope,validBlockId} from "./block-schema.js";
import {repositoryFail as fail,equalRepositoryPayload as equal} from "../application/workspace-repository-contract.js";

// Optional prompts, never inferred claims, requirements, or quality scores.
// Separate from the page template ID: no physical schema/rules change.
const template=(id,label,prompts)=>Object.freeze({id,label,prompts:Object.freeze(prompts)});
export const PROTOCOL_TEMPLATES=Object.freeze([
 template("free","Libre",[]),
 template("analytic","Analítica",["¿Qué distinciones conceptuales necesita aclarar?","¿Qué razones o contraejemplos resultan pertinentes?"]),
 template("hermeneutic","Hermenéutica",["¿Qué textos, tradiciones y contextos de interpretación consultará?"]),
 template("phenomenological","Fenomenológica",["¿Qué fenómeno y modos de aparición desea describir?"]),
 template("dialectical","Dialéctica",["¿Qué tensiones, mediaciones o transformaciones examinará?"]),
 template("genealogical","Genealógica",["¿Qué prácticas y condiciones históricas desea investigar?"]),
 template("historiographical","Historiográfica",["¿Qué fuentes, periodización y contexto utilizará?"]),
 template("comparative","Comparativa",["¿Qué términos y criterios harán explícita la comparación?"]),
 template("interdisciplinary","Interdisciplinaria",["¿Qué disciplinas, fuentes y límites metodológicos distinguirá?"])
]);
export const PROTOCOL_FIELDS=Object.freeze([
 ["object","Objeto de estudio"],["problematic","Problemática"],["problem","Problema"],
 ["justification","Justificación"],["objectives","Objetivos"],["method","Método"],
 ["delimitation","Delimitación"],["hypothesis","Hipótesis"],["thesis","Tesis"]
].map(([id,label])=>Object.freeze({id,label})));
const keys=PROTOCOL_FIELDS.map(f=>f.id);
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const exact=(v,k)=>plain(v)&&Object.keys(v).length===k.length&&k.every(id=>Object.hasOwn(v,id));
const templateIds=new Set(PROTOCOL_TEMPLATES.map(t=>t.id));
const MAX_REVISIONS=50,MAX_FIELD_BYTES=8192,MAX_STATE_BYTES=32768;
const bytes=v=>new TextEncoder().encode(v).length;
function checkedState(state){
 if(!exact(state,["templateId","fields"])||!templateIds.has(state.templateId)||!plain(state.fields)||
    Object.keys(state.fields).some(k=>!keys.includes(k)))fail("INVALID","Protocolo incompatible.");
 const fields={};
 for(const k of keys){
  const v=Object.hasOwn(state.fields,k)?state.fields[k]:null;
  if(v!==null&&typeof v!=="string")fail("INVALID","Campo de protocolo incompatible.");
  if(v!==null&&bytes(v)>MAX_FIELD_BYTES)fail("LIMIT","Campo de protocolo fuera del límite local.");
  // Preserve exact nonblank wording. Empty fields are optional, not claims.
  fields[k]=v===null||!v.trim()?null:v;
 }
 const result=Object.freeze({templateId:state.templateId,fields:Object.freeze(fields)});
 if(bytes(JSON.stringify(result))>MAX_STATE_BYTES)fail("LIMIT","Protocolo fuera del presupuesto local.");
 return result;
}

// Synthetic local draft only, one project, no external storage or authority.
// The caller supplies the current Project observation to read its question;
// question is never embedded in protocol state, revisions or write requests.
export function createSyntheticResearchProtocol({uid,scope,project,templateId="free"}){
 let owner;try{owner=Object.freeze({...validateScope(scope)});}catch{fail("INVALID","Ámbito de protocolo inválido.");}
 if(owner.scopeKind!=="project"||!validBlockId(uid)||!exact(project,["uid","id","synthetic","researchQuestion"])||
    project.synthetic!==true||project.uid!==uid||project.id!==owner.projectId)fail("READ_ONLY","Proyecto sintético requerido.");
 function question(observation){
  guard();
  if(!exact(observation,["uid","id","synthetic","researchQuestion"])||observation.synthetic!==true||observation.uid!==uid||observation.id!==owner.projectId)fail("READ_ONLY","Proyecto sintético distinto.");
  const v=observation.researchQuestion;
  if(v!==null&&(typeof v!=="string"||v.length>1200))fail("INVALID","Pregunta del proyecto incompatible.");
  return v===null||!v.trim()?null:v;
 }
 let closed=false;
 function guard(){if(closed)fail("SESSION_ENDED","Protocolo cerrado.");}
 question(project); // validate without retaining the project or question
 const identity=Object.freeze({uid,scope:owner,synthetic:true});
 const initial=checkedState({templateId,fields:{}});
 let current=Object.freeze({revision:0,state:initial});
 const history=[current];
 function get(){guard();return current;}
 function revise(operation){
  guard();
  if(!exact(operation,["expectedRevision","state"])||!Number.isSafeInteger(operation.expectedRevision)||operation.expectedRevision<0)fail("INVALID","Revisión de protocolo incompatible.");
  if(operation.expectedRevision!==current.revision)fail("CONFLICT","La formulación cambió.");
  const state=checkedState(operation.state);
  if(equal(state,current.state))return current;
  if(history.length>=MAX_REVISIONS)fail("LIMIT","Historial local lleno; no se descartarán formulaciones.");
  current=Object.freeze({revision:current.revision+1,state});history.push(current);return current;
 }
 return Object.freeze({identity,get,question,revise,history(){guard();return Object.freeze(history.slice());},
  close(){closed=true;history.length=0;current=null;}});
}
