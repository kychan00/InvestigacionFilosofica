import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {clearRetiredReadingContent} from "./reading-private-dom.js";
import {validateReadingState} from "../application/reading-plan.js";

const roles=[["","Sin clasificar"],["primary","Fuente primaria"],["secondary","Fuente secundaria"]];
const statuses=[["","Sin definir"],["toRead","Por leer"],["reading","En lectura"],["studied","Estudiada"]];
const label=(options,value)=>options.find(([k])=>k===(value??""))?.[1]??"Sin registrar";
const page=value=>value===""?null:/^[1-9]\d*$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):NaN;
const describe=state=>state?[label(roles,state.role),label(statuses,state.status),"Página "+(state.currentPage??"sin registrar")+" de "+(state.totalPages??"extensión desconocida")].join(" · "):"No disponible";
// Independent of the per-generation list. The recovery coordinator owns the
// pending intention, never the DOM. No private comparison while invalidated.
export function createAuthorizedReadingEditPanel({recovery,session,onChange=()=>{},canReview=()=>true},doc=globalThis.document){
 const life=createScopeLifecycle(),renderLife=createScopeLifecycle(),E=(tag,props)=>el(tag,props,doc);
 const element=E("section",{className:"if-ws-reading-form",attrs:{hidden:true,"aria-label":"Edición autorizada de seguimiento"}});
 let disposed=false;
 function clear(){
  try{renderLife.reset();}finally{for(const child of Array.from(element.children))clearRetiredReadingContent(child);element.replaceChildren();element.hidden=true;}
 }
 function button(text,fn,disabled=false){
  const b=E("button",{className:"if-ui-button if-ui-button--secondary",attrs:{disabled},children:[E("span",{className:"if-ui-button-label",text})]});renderLife.listen(b,"click",fn);return b;
 }
 function heading(text){const h=E("h3",{text,attrs:{tabindex:-1}});element.append(h);return h;}
 function controls(...buttons){element.append(E("div",{className:"if-ws-reading-actions",children:buttons}));}
 function choose(name,options,value){
  const input=E("select",{className:"if-ui-input",attrs:{"aria-label":name},children:options.map(([value,text])=>E("option",{text,attrs:{value}}))});input.value=value??"";
  element.append(E("label",{className:"if-ws-reading-field",children:[E("span",{text:name}),input]}));return input;
 }
 function number(name,value){
  const input=E("input",{className:"if-ui-input",attrs:{type:"number",min:1,step:1,"aria-label":name}});input.value=value??"";
  element.append(E("label",{className:"if-ws-reading-field",children:[E("span",{text:name}),input]}));return input;
 }
 function discard(){try{recovery.discard();sync();}catch{/* no discard in flight */}}
 function form(base){
  clear();element.hidden=false;const h=heading("Editar seguimiento de prueba");
  const role=choose("Clasificación de lectura",roles,base.state.role),status=choose("Estado de lectura",statuses,base.state.status);
  const current=number("Página actual",base.state.currentPage),total=number("Total de páginas",base.state.totalPages);
  const feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});element.append(feedback);
  controls(button("Guardar seguimiento",async()=>{
   let state;try{if(!current.validity.valid||!total.validity.valid)throw Error("invalid");state=validateReadingState({role:role.value||null,status:status.value||null,currentPage:page(current.value),totalPages:page(total.value)});}
   catch{feedback.textContent="Revise las páginas y los datos del seguimiento.";return;}
   const flight=recovery.submit(state);sync();
   try{await flight;}catch{if(!disposed&&feedback.isConnected)feedback.textContent="No se pudo preparar la edición vigente.";}
   if(!disposed)sync();
  }),button("Cancelar seguimiento",discard));onChange();h.focus();
 }
 function sync(){
  if(disposed)return;
  const phase=recovery.phase;
  if(phase==="editing"){onChange();return;}
  const focused=element.contains(doc.activeElement);
  clear();
  if(phase==="idle"||phase==="closed"){onChange();if(focused&&phase==="idle")onChange({restoreFocus:true});return;}
  element.hidden=false;const h=heading("Recuperación de seguimiento");
  const message=E("p",{attrs:{role:"status","aria-live":"polite"}});element.append(message);
  if(phase==="saving"||phase==="reviewing"){
   message.textContent=phase==="saving"?"Confirmando escritura de prueba…":"Consultando estado actual…";
  }else if(phase==="awaitingReview"){
   message.textContent="Consulte el estado actual antes de decidir. No se reenviará la operación.";
   controls(button("Revisar estado actual",async()=>{const flight=recovery.review();sync();try{await flight;}catch{/* safe generic status */}if(!disposed)sync();},!canReview()),button("Descartar intención",discard));
  }else if(phase==="reviewed"){
   let result;try{result=recovery.getReview();}catch{clear();onChange();return;}
   message.textContent=result.historicalOutcome==="acknowledged"?"Operación respondida; estado actual consultado.":"No se ha establecido el resultado histórico de la operación.";
   const status={matchesIntent:"El estado actual coincide con la intención.",differs:"El estado actual difiere de la intención.",assignmentUnavailable:"La asignación original no está disponible; no se trasladará la edición.",incompatibleBase:"La revisión actual no es una base compatible."}[result.status];
   element.append(E("p",{text:status}),E("dl",{className:"if-ws-notebook-consultation-details",children:[...[[ "Estado original",result.base],["Su intención",result.intended],["Estado actual",result.current]].flatMap(([name,state])=>[E("dt",{text:name}),E("dd",{text:describe(state)})])]}));
   controls(...(result.canEdit?[button("Editar desde estado actual",()=>{try{form(recovery.reopen());}catch{sync();}})]:[]),button("Cerrar revisión",discard));
  }
  onChange();if(focused)h.focus({preventScroll:true});
 }
 life.addCleanup(session.subscribeInvalidation(()=>sync()));
 return Object.freeze({element,begin(ref){if(disposed||recovery.phase!=="idle")return false;form(recovery.begin(ref));return true;},sync,
  destroy(){if(disposed)return;disposed=true;try{life.dispose();}finally{try{clear();}finally{renderLife.dispose();element.remove();recovery.close();}}}});
}
