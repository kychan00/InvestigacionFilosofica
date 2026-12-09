import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {createSearchField} from "../../shared/ui/field.js";
import {equalRepositoryPayload as equal} from "../application/workspace-repository-contract.js";
import {filterReadingRows} from "../application/reading-filter.js";
import {createNotebookConsultationView,createAuthorizedNotebookConsultationView} from "./notebook-consultation-view.js";
import {createAuthorizedReadingViewSource} from "../application/authorized-reading-view-source.js";
import {clearRetiredReadingContent} from "./reading-private-dom.js";
const roles=[["","Sin clasificar"],["primary","Fuente primaria"],["secondary","Fuente secundaria"]];
const statuses=[["","Sin definir"],["toRead","Por leer"],["reading","En lectura"],["studied","Estudiada"]];
const labelOf=(options,value)=>options.find(([key])=>key===(value??""))?.[1]??"Sin definir";
function pageValue(value){
 if(value==="")return null;
 if(!/^[1-9]\d*$/.test(value)||!Number.isSafeInteger(Number(value)))throw Error("Página inválida");
 return Number(value);
}
function bibliographyArticle(row,authorized,doc){
 const details=[],notices=["La ficha privada no acredita por sí sola que esa edición haya sido consultada.","Las citas históricas conservan su propia evidencia."];
 function add(label,value){if(value!==null&&value!==undefined&&value!=="")details.push({label,value:String(value)});}
 function section(label,record){
  if(!record)return;
  const e=record.fields.edition,b=record.fields.bibliography;
  add(label,b.title||"Título sin registrar");add("Autoría",b.noAuthor?"Sin autor declarado":b.authors||"Sin confirmar");
  add("Año",e.year??"Sin registrar");add("Edición",e.label);add("Año original",e.originalYear);add("Traducción",e.translator);add("Editorial",e.publisher||b.publisher);
  add("DOI",b.doi);add("URL",e.url||b.url);add("Vista previa APA",record.apa.reference??"Referencia incompleta");
  for(const warning of record.apa.warnings)notices.push(label+": "+warning);
 }
 section("Registro bibliográfico",row.registered);
 if(row.privateStatus==="available")section("Ficha privada",row.privateRecord);
 else notices.push(row.privateStatus==="incompatible"?"Ficha privada incompatible; revise el registro original.":"No hay ficha privada registrada.");
 return (authorized?createAuthorizedNotebookConsultationView:createNotebookConsultationView)({title:row.title,status:"Bibliografía · procedencias separadas",body:"",kind:"work",details,notices,readOnly:true,synthetic:!authorized},doc);
}
export function createReadingBibliographyArticle(row,doc=globalThis.document){return bibliographyArticle(row,false,doc);}
export function createAuthorizedReadingBibliographyArticle(row,doc=globalThis.document){return bibliographyArticle(row,true,doc);}
export function createReadingView({plan,bibliography,onConsult},doc=globalThis.document){
 if(plan?.identity?.synthetic!==true||!equal(plan.identity,bibliography?.identity))throw TypeError("Plan sintético de lectura requerido");
 return mountReadingView({plan,bibliography,onConsult},false,doc);
}
export function createAuthorizedReadingView({session,onConsult,onEdit=null},doc=globalThis.document){
 const source=createAuthorizedReadingViewSource(session);
 return mountReadingView({...source,onConsult,onEdit},true,doc);
}
function mountReadingView({plan,bibliography,onConsult,onEdit=null,guard=()=>{}},authorized,doc){
 if(typeof onConsult!=="function")throw TypeError("Consulta bibliográfica requerida");
 guard();const bibliographyIssues=bibliography.issues().length,trackingIssues=authorized?plan.issues().length:0;guard();
 let mounting=true;
 const life=createScopeLifecycle(),rowsLife=createScopeLifecycle(),E=(tag,props)=>el(tag,props,doc);
 const own=c=>{life.addCleanup(()=>c.destroy());return c;};
 const heading=E("h2",{text:"Lecturas de mi investigación",attrs:{tabindex:-1}});
 const feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});
 let offset=0,draft=null;
 const search=own(createSearchField({id:"if-ws-reading-search",label:"Buscar lectura",placeholder:"Título de la obra",onChange:()=>{offset=0;render();}},doc));
 search.input.maxLength=240;
 function select(label,options){
  const input=E("select",{className:"if-ui-input",attrs:{"aria-label":label},children:options.map(([value,text])=>E("option",{text,attrs:{value}}))});
  return {input,element:E("label",{className:"if-ws-reading-field",children:[E("span",{text:label}),input]})};
 }
 const roleFilter=select("Filtrar clasificación",[["all","Todas"],["unset","Sin clasificar"],...roles.slice(1)]);
 const statusFilter=select("Filtrar estado",[["all","Todos"],["unset","Sin definir"],...statuses.slice(1)]);
 roleFilter.input.value="all";statusFilter.input.value="all";
 for(const field of [roleFilter,statusFilter])life.listen(field.input,"change",()=>{offset=0;render();});
 const filters=E("div",{className:"if-ws-reading-filters",children:[search.element,roleFilter.element,statusFilter.element]});
 const list=E("div",{className:"if-ws-reading-list",attrs:{"aria-label":"Resultados de lecturas"}});
 const count=E("p",{className:"if-ws-kicker",attrs:{role:"status","aria-live":"polite"}});
 const previous=own(createButton({label:"Lecturas anteriores",variant:"ghost",onPress:()=>{offset=Math.max(0,offset-20);render();}},doc));
 const next=own(createButton({label:"Lecturas siguientes",variant:"ghost",onPress:()=>{offset+=20;render();}},doc));
 const nav=E("div",{className:"if-ws-reading-actions",children:[previous.element,next.element]});
 const role=select("Clasificación de lectura",roles),status=select("Estado de lectura",statuses);
 function numeric(label){const input=E("input",{className:"if-ui-input",attrs:{type:"number",min:1,step:1,"aria-label":label}});return {input,element:E("label",{className:"if-ws-reading-field",children:[E("span",{text:label}),input]})};}
 const current=numeric("Página actual"),total=numeric("Total de páginas");
 const editTitle=E("h3",{attrs:{tabindex:-1}}),formStatus=E("p",{attrs:{role:"status","aria-live":"polite"}});
 const save=own(createButton({label:"Guardar seguimiento",variant:"primary",onPress:commit},doc));
 const cancel=own(createButton({label:"Cancelar seguimiento",variant:"ghost",onPress:()=>finish("Edición cancelada.")},doc));
 const form=E("section",{className:"if-ws-reading-form",attrs:{hidden:true,"aria-label":"Editar seguimiento de lectura"},children:[editTitle,E("p",{text:"El progreso es una posición declarada, no una confirmación de lectura completa."}),role.element,status.element,current.element,total.element,formStatus,E("div",{className:"if-ws-reading-actions",children:[save.element,cancel.element]})]});
 const element=E("section",{className:"if-ws-reading-view",attrs:{"aria-label":"Lecturas de mi investigación"},children:[heading,E("p",{className:"if-ws-kicker",text:authorized?(onEdit?"Fixture QA · edición de prueba, sin escritura remota.":"Emulador QA · seguimiento confirmado · solo consulta."):"Datos ficticios · seguimiento en memoria."}),...(bibliographyIssues?[E("p",{className:"if-ws-kicker",text:"Hay "+bibliographyIssues+" incidencias bibliográficas que requieren revisión."})]:[]),...(trackingIssues?[E("p",{className:"if-ws-kicker",text:"Hay "+trackingIssues+" incidencias de seguimiento que requieren revisión."})]:[]),filters,feedback,...(authorized?[]:[form]),count,list,nav]});
 function clearForm(){draft=null;form.hidden=true;editTitle.textContent="";role.input.value="";status.input.value="";current.input.value="";total.input.value="";formStatus.textContent="";}
 function finish(message){const ref=draft?.ref;clearForm();render();feedback.textContent=message;const target=[...list.querySelectorAll("article")].find(n=>n.getAttribute("data-reading-id")===ref?.id)?.querySelector("button");(target??heading).focus();}
 function start(ref){
  if(authorized||life.disposed)return;
  if(draft){formStatus.textContent="Ya hay un seguimiento pendiente. Guárdelo o cancélelo antes de editar otro.";editTitle.focus();return;}
  const row=plan.get(ref);draft={ref:row.ref,revision:row.revision};
  editTitle.textContent="Seguimiento · "+row.title;role.input.value=row.state.role??"";status.input.value=row.state.status??"";
  current.input.value=row.state.currentPage??"";total.input.value=row.state.totalPages??"";
  formStatus.textContent="";form.hidden=false;feedback.textContent="";editTitle.focus();
 }
 function commit(){
  if(authorized||life.disposed||!draft)return;
  try{
   if(!current.input.validity.valid||!total.input.validity.valid)throw Error("Página inválida");
   plan.update(draft.ref,{expectedRevision:draft.revision,state:{role:role.input.value||null,status:status.input.value||null,currentPage:pageValue(current.input.value),totalPages:pageValue(total.input.value)}});
  }catch(error){formStatus.textContent=error?.code==="CONFLICT"?"El seguimiento cambió. Cancele y vuelva a abrirlo.":"Revise las páginas y los datos del seguimiento.";return;}
  finish("Seguimiento guardado en memoria.");
 }
 function render(){
  if(life.disposed)return;
  try{rowsLife.reset();}finally{list.replaceChildren();}
  let result;
  try{guard();result=filterReadingRows(plan.list(),{query:search.input.value.slice(0,240),role:roleFilter.input.value,status:statusFilter.input.value,offset});guard();}
  catch(error){if(!authorized)throw error;destroy();if(mounting)throw error;return;}
  if(life.disposed)return;
  offset=result.offset;count.textContent=result.total?"Lecturas "+(offset+1)+"–"+(offset+result.rows.length)+" de "+result.total:"No hay lecturas coincidentes.";
  previous.update({disabled:result.previousOffset===null});next.update({disabled:result.nextOffset===null});nav.hidden=result.total<=20;
  for(const row of result.rows){
   const progress=row.progress,percent=progress?.percent??null;
   const progressText=!progress?"Progreso desconocido":progress.currentPage===null?"Página actual sin registrar":"Página "+progress.currentPage+(progress.totalPages===null?" · extensión sin registrar":" de "+progress.totalPages+(percent===null?"":" · "+Number(percent.toFixed(1))+" %"));
   const classification=row.state?labelOf(roles,row.state.role)+" · "+labelOf(statuses,row.state.status):row.trackingStatus==="unenrolled"?"Seguimiento sin inicializar":"Registro de seguimiento incompatible";
   const editable=!authorized||typeof onEdit==="function"&&row.trackingStatus==="ready"&&row.projectStatus==="active";
   const edit=editable?createButton({label:"Editar seguimiento",variant:"secondary",onPress:()=>{if(life.disposed)return;if(!authorized){start(row.ref);return;}try{guard();if(onEdit(row.ref)===false&&!life.disposed)feedback.textContent="Resuelva la edición o consulta pendiente.";}catch{if(!life.disposed)feedback.textContent="No se pudo abrir la edición vigente.";} }},doc):null;
   const consult=createButton({label:"Consultar bibliografía",variant:"ghost",onPress:()=>{
    if(life.disposed)return;
    let item;try{guard();item=bibliography.get(row.ref);guard();}catch(error){if(!authorized)throw error;destroy();return;}
    if(!life.disposed){const accepted=onConsult(item,consult.element);if(authorized&&!life.disposed)feedback.textContent=accepted===false?"Cierre la consulta actual o termine la edición antes de abrir otra.":"";}
   }},doc);
   if(edit)rowsLife.addCleanup(()=>edit.destroy());rowsLife.addCleanup(()=>consult.destroy());
   const article=E("article",{className:"if-ws-reading-row",attrs:{"aria-label":row.title},children:[E("h3",{text:row.title}),E("p",{text:classification}),E("p",{className:"if-ws-kicker",text:progressText}),E("div",{className:"if-ws-reading-actions",children:[...(edit?[edit.element]:[]),consult.element]})]});
   article.setAttribute("data-reading-id",row.ref.id);list.append(article);
   if(authorized)rowsLife.addCleanup(()=>clearRetiredReadingContent(article));
  }
 }
 function destroy(){if(life.disposed)return;try{life.dispose();}finally{try{rowsLife.dispose();}finally{clearForm();search.input.disabled=true;search.input.value="";if(authorized)clearRetiredReadingContent(element);element.replaceChildren();element.remove();}}}
 try{render();}catch(error){destroy();throw error;}finally{mounting=false;}
 return Object.freeze({element,get hasPending(){return draft!==null;},destroy});
}
