import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {PROTOCOL_FIELDS,PROTOCOL_TEMPLATES} from "../domain/research-protocol.js";
import {equalRepositoryPayload as equal} from "../application/workspace-repository-contract.js";
import {clearRetiredReadingContent} from "./reading-private-dom.js";

// Local fixture only. Neither this view nor its provider writes Project.
export function createResearchProtocolView({protocol,readProject,canEdit=()=>true},doc=globalThis.document){
 if(protocol?.identity?.synthetic!==true||typeof readProject!=="function"||typeof canEdit!=="function")throw TypeError("Protocolo sintético requerido.");
 const life=createScopeLifecycle(),E=(tag,props)=>el(tag,props,doc);
 const own=props=>{const b=createButton(props,doc);life.addCleanup(()=>b.destroy());return b;};
 let base=protocol.get(),disposed=false,composing=new Set();
 const title=E("h2",{text:"Protocolo de investigación",attrs:{tabindex:-1}});
 const question=E("p",{className:"if-ws-protocol-value"});
 const feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});
 const form=E("section",{className:"if-ws-reading-form",attrs:{hidden:true,"aria-label":"Formulación del protocolo"}});
 const selector=E("select",{className:"if-ui-input",attrs:{"aria-label":"Enfoque metodológico"},children:PROTOCOL_TEMPLATES.map(t=>E("option",{text:t.label,attrs:{value:t.id}}))});
 const prompts=E("ul",{attrs:{"aria-label":"Orientaciones optativas"}});
 const fields=new Map();
 for(const {id,label} of PROTOCOL_FIELDS){
  const input=E("textarea",{className:"if-ui-input",attrs:{rows:3,"aria-label":label,autocomplete:"off"}});
  fields.set(id,input);
  form.append(E("label",{className:"if-ws-reading-field",children:[E("span",{text:label+" (opcional)"}),input]}));
  life.listen(input,"compositionstart",()=>{composing.add(input);syncButtons();});
  life.listen(input,"compositionend",()=>{composing.delete(input);syncButtons();});
  life.listen(input,"input",()=>syncButtons());
 }
 form.prepend(E("label",{className:"if-ws-reading-field",children:[E("span",{text:"Enfoque metodológico (opcional)"}),selector]}),prompts);
 const currentDetails=E("dl",{className:"if-ws-protocol-details",attrs:{"aria-label":"Formulación vigente"}});
 const history=E("section",{attrs:{hidden:true,"aria-label":"Historial de formulaciones"}});
 const revision=E("select",{className:"if-ui-input",attrs:{"aria-label":"Revisión del protocolo"}});
 const details=E("dl",{className:"if-ws-protocol-details"});
 history.append(E("h3",{text:"Formulaciones anteriores"}),E("label",{className:"if-ws-reading-field",children:[E("span",{text:"Consultar revisión"}),revision]}),details);
 const edit=own({label:"Editar protocolo",onPress:open});
 const save=own({label:"Guardar formulación",variant:"primary",onPress:commit});
 const cancel=own({label:"Cancelar edición",variant:"ghost",onPress:cancelEdit});
 const showHistory=own({label:"Consultar historial",variant:"ghost",onPress:toggleHistory});
 form.append(E("div",{className:"if-ws-reading-actions",children:[save.element,cancel.element]}));
 const element=E("section",{className:"if-ws-protocol-view",attrs:{"aria-label":"Protocolo de investigación"},children:[title,E("p",{className:"if-ws-kicker",text:"Datos ficticios · cambios en memoria · todos los campos son opcionales."}),E("h3",{text:"Pregunta del proyecto"}),question,E("p",{text:"La pregunta se modifica en el proyecto, no en este protocolo."}),E("div",{className:"if-ws-reading-actions",children:[edit.element,showHistory.element]}),feedback,currentDetails,form,history]});
 function refreshQuestion(){
  if(disposed)return false;
  try{question.textContent=protocol.question(readProject())??"Sin pregunta registrada.";return true;}
  catch{destroy();return false;}
 }
 function state(){return {templateId:selector.value,fields:Object.fromEntries([...fields].map(([id,input])=>[id,input.value.trim()?input.value:null]))};}
 function syncButtons(){
  if(disposed)return;
  save.update({disabled:composing.size>0||equal(state(),base.state)});
  cancel.update({disabled:composing.size>0});
 }
 function renderPrompts(){
  const chosen=PROTOCOL_TEMPLATES.find(t=>t.id===selector.value);
  prompts.replaceChildren(...(chosen?.prompts??[]).map(text=>E("li",{text})));prompts.hidden=!chosen?.prompts.length;
 }
 function resetForm(){
  composing.clear();selector.value=base.state.templateId;
  for(const [id,input] of fields)input.value=base.state.fields[id]??"";
  renderPrompts();syncButtons();
 }
 function hideHistory(){
  history.hidden=true;for(const n of Array.from(details.children))clearRetiredReadingContent(n);
  details.replaceChildren();revision.replaceChildren();showHistory.update({label:"Consultar historial"});
 }
 function renderCurrent(){
  for(const n of Array.from(currentDetails.children))clearRetiredReadingContent(n);currentDetails.replaceChildren();
  const {templateId,fields}=protocol.get().state;
  const entries=[["Enfoque",PROTOCOL_TEMPLATES.find(t=>t.id===templateId).label],...PROTOCOL_FIELDS.filter(f=>fields[f.id]!==null).map(f=>[f.label,fields[f.id]])];
  currentDetails.append(...entries.flatMap(([label,text])=>[E("dt",{text:label}),E("dd",{text})]));
 }
 function open(){
  if(disposed||!form.hidden||!canEdit()||!refreshQuestion())return;
  base=protocol.get();hideHistory();resetForm();currentDetails.hidden=true;form.hidden=false;edit.update({disabled:true});showHistory.update({disabled:true});selector.focus();feedback.textContent="";
 }
 function finish(message){
  form.hidden=true;composing.clear();for(const input of fields.values())input.value="";
  selector.value="free";prompts.replaceChildren();prompts.hidden=true;
  renderCurrent();currentDetails.hidden=false;edit.update({disabled:false});showHistory.update({disabled:false});feedback.textContent=message;edit.element.focus();
 }
 function commit(){
  if(disposed||form.hidden||composing.size||!canEdit()||!refreshQuestion())return;
  try{base=protocol.revise({expectedRevision:base.revision,state:state()});}
  catch(error){feedback.textContent=error?.code==="CONFLICT"?"La formulación cambió; conserve su borrador o cancele para consultar de nuevo.":error?.code==="LIMIT"?"Se alcanzó un límite local; no se descartó su texto.":"Revise los datos del protocolo.";return;}
  finish("Formulación guardada en memoria · revisión "+base.revision+".");
 }
 function cancelEdit(){if(!disposed&&!form.hidden&&!composing.size)finish("Edición cancelada.");}
 function renderHistory(){
  if(disposed||history.hidden)return;
  const selected=protocol.history().find(item=>String(item.revision)===revision.value);
  for(const n of Array.from(details.children))clearRetiredReadingContent(n);details.replaceChildren();
  if(!selected)return;
  const rows=[["Enfoque",PROTOCOL_TEMPLATES.find(t=>t.id===selected.state.templateId).label],...PROTOCOL_FIELDS.map(f=>[f.label,selected.state.fields[f.id]??"Sin formular"])];
  details.append(...rows.flatMap(([label,text])=>[E("dt",{text:label}),E("dd",{text})]));
 }
 function toggleHistory(){
  if(disposed||!form.hidden||!refreshQuestion())return;
  if(!history.hidden){hideHistory();showHistory.element.focus();return;}
  const items=protocol.history();revision.replaceChildren(...items.slice().reverse().map(item=>E("option",{text:"Revisión "+item.revision,attrs:{value:String(item.revision)}})));
  revision.value=String(items.at(-1).revision);history.hidden=false;showHistory.update({label:"Cerrar historial"});renderHistory();revision.focus();
 }
 function destroy(){
  if(disposed)return;disposed=true;
  // Scrub before detaching buttons; retained nodes must not carry text.
  try{for(const input of fields.values())input.value="";clearRetiredReadingContent(element);}
  finally{try{life.dispose();}finally{base=null;composing.clear();fields.clear();element.replaceChildren();element.remove();}}
 }
 life.listen(selector,"change",()=>{renderPrompts();syncButtons();});
 life.listen(revision,"change",renderHistory);
 if(!refreshQuestion())throw Error("Proyecto sintético no disponible.");
 renderCurrent();
 return Object.freeze({element,refreshQuestion,destroy,get hasPending(){return !disposed&&!form.hidden;}});
}
