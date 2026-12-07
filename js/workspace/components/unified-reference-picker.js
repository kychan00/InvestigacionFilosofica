import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {createSearchField} from "../../shared/ui/field.js";
const categories=[["all","Todo"],["pages","Páginas"],["works","Obras"],["notes","Notas"],["citations","Citas"]];
export function createUnifiedReferencePicker({catalog,onSelect,onCancel},doc=globalThis.document){
 const life=createScopeLifecycle(),E=(tag,props)=>el(tag,props,doc);
 const element=E("section",{className:"if-ws-unified-picker",attrs:{hidden:true,"aria-label":"Referencias de mi investigación"}});
 const heading=E("h3",{text:"Referencias de mi investigación"});
 const category=E("select",{className:"if-ui-input",attrs:{"aria-label":"Categoría de referencias"},children:categories.map(([value,text])=>E("option",{text,attrs:{value}}))});
 const target=E("select",{className:"if-ui-input",attrs:{"aria-label":"Resultado de referencia"}});
 const detail=E("p",{className:"if-ws-unified-preview"}),notice=E("p",{className:"if-ws-kicker",attrs:{role:"status",hidden:true}}),status=E("p",{className:"if-ws-kicker",attrs:{role:"status","aria-live":"polite"}});
 let offset=0,result=null,blocked=false,blockReason="",disposed=false,generation=0;
 const current=ticket=>!disposed&&!element.hidden&&ticket===generation;
 const authorized=catalog.identity?.synthetic===false;
 const safeError=error=>authorized?"La referencia no está disponible en la lectura vigente.":error.message;
 const own=c=>{life.addCleanup(()=>c.destroy());return c;};
 const search=own(createSearchField({id:"if-ws-unified-search",label:"Buscar en mi investigación",placeholder:"Título, autor, nota, edición…",onChange:()=>{offset=0;refresh(false);}},doc));
 search.input.maxLength=240;
 // An authorized query is private even while a native IME is composing.
 // Late events on a hidden picker must not retain text or reopen the catalogue.
 if(authorized){
  const clearHiddenQuery=()=>{if(element.hidden)search.input.value="";};
  life.listen(search.input,"input",clearHiddenQuery);
  life.listen(search.input,"compositionend",clearHiddenQuery);
 }
 const button=(label,onPress,variant="ghost")=>own(createButton({label,onPress,variant},doc));
 const choose=button("Vincular referencia seleccionada",()=>{
  if(disposed||element.hidden||blocked||!target.value)return;
  const key=target.value,ticket=generation;
  try{if(onSelect(key)===false&&current(ticket))status.textContent="No se pudo aplicar la selección. Revise el estado del documento.";}
  catch(error){
   // A removed or incompatible record cannot remain a selected, actionable
   // preview. Re-read without silently selecting another row.
   if(!current(ticket))return;
   refresh(false);if(current(ticket))status.textContent=safeError(error);
  }
 },"primary");
 const cancel=button("Cancelar búsqueda de referencias",()=>{if(!disposed&&!element.hidden)onCancel();});
 const previous=button("Resultados anteriores",()=>{offset=Math.max(0,offset-20);refresh(false);});
 const next=button("Resultados siguientes",()=>{if(result?.nextOffset!==null&&result?.nextOffset!==undefined){offset=result.nextOffset;refresh(false);}});
 const nav=E("div",{className:"if-ws-editor-tools",children:[previous.element,next.element]});
 function describe(){
  const entry=result?.entries.find(e=>e.key===target.value);
  choose.update({label:entry?.action==="inspect"?"Consultar referencia seleccionada":entry?.action==="reviewCitation"?"Revisar cita seleccionada":"Vincular referencia seleccionada",disabled:blocked||!entry});
  detail.textContent=entry?[entry.title,entry.detail,entry.preview].filter(Boolean).join("\n"):"";
  previous.update({disabled:!result||offset===0});next.update({disabled:!result||result.nextOffset===null});
  nav.hidden=!result||result.total<=20;
  notice.hidden=!blocked;notice.textContent=blocked?blockReason:"";
 }
 function refresh(preserve=true){
  if(disposed||element.hidden)return;
  const selected=preserve?target.value:"",ticket=generation;
  try{
   // A synchronous authority check may retire this picker inside catalog.search.
   let next=catalog.search({query:search.input.value,category:category.value,offset,limit:20});
   if(!current(ticket))return;
   if(offset>0&&!next.entries.length){offset=0;next=catalog.search({query:search.input.value,category:category.value,offset,limit:20});}
   if(!current(ticket))return;
   result=next;
   status.textContent=result.total?("Resultados "+(offset+1)+"–"+(offset+result.entries.length)+" de "+result.total):"No hay referencias coincidentes.";
   if(result.issues.length)status.textContent+=" · "+result.issues.length+" registros heredados no compatibles.";
  }catch(error){if(!current(ticket))return;result=null;status.textContent=safeError(error);}
  if(!current(ticket))return;
  target.replaceChildren(E("option",{text:"Seleccione una referencia",attrs:{value:""}}),...(result?.entries??[]).map(e=>E("option",{text:e.title+" · "+e.detail,attrs:{value:e.key}})));
  target.value=result?.entries.some(e=>e.key===selected)?selected:"";describe();
 }
 life.listen(category,"change",()=>{offset=0;refresh(false);});life.listen(target,"change",describe);
 life.listen(element,"keydown",event=>{if(!disposed&&!element.hidden&&event.key==="Escape"&&!event.isComposing){event.preventDefault();event.stopPropagation();onCancel();}});
 element.append(heading,search.element,category,status,notice,target,detail,nav,E("div",{className:"if-ws-editor-tools",children:[choose.element,cancel.element]}));
 function clear(){
  generation++;
  result=null;offset=0;search.update({value:""});
  // createField intentionally defers normal updates during composition. A
  // privacy reset is not a normal edit: erase the native value immediately.
  if(authorized)search.input.value="";
  category.value="all";target.replaceChildren();
  status.textContent="";describe();
 }
 return {element,open({reset=true}={}){if(disposed)return false;if(reset)clear();element.hidden=false;const ticket=generation;refresh(!reset);if(!current(ticket))return false;search.input.focus();return true;},
  close({preserve=false}={}){element.hidden=true;if(authorized||!preserve)clear();else generation++;},
  setBlocked(value,reason=""){if(blocked!==!!value||blockReason!==reason){blocked=!!value;blockReason=reason;describe();}},
  destroy(){if(disposed)return;disposed=true;element.hidden=true;clear();life.dispose();element.remove();}};
}
