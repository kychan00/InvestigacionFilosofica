import {createElement as el} from "../../shared/dom/elements.js";
import {createButton} from "../../shared/ui/button.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {TASK_STATES} from "../application/research-organization.js";
import {clearRetiredReadingContent as scrub} from "./reading-private-dom.js";

const labels={open:"Pendiente",inProgress:"En curso",done:"Terminada",archived:"Archivada"};
export function createResearchOrganizationView({organization,allocateId},doc=globalThis.document){
 if(organization?.identity?.synthetic!==true||typeof allocateId!=="function")throw TypeError("Organización sintética requerida.");
 const life=createScopeLifecycle(),stage=createScopeLifecycle(),formLife=createScopeLifecycle(),E=(tag,props)=>el(tag,props,doc);
 const heading=E("h3",{text:"Bitácora y tareas",attrs:{tabindex:-1}});
 const feedback=E("p",{attrs:{role:"status","aria-live":"polite"}});
 const tabs=E("div",{className:"if-ws-reading-actions"});
 const body=E("div",{className:"if-ws-reading-export-items"});
 const form=E("section",{attrs:{hidden:true,"aria-label":"Edición de organización"},className:"if-ws-reading-form"});
 const element=E("section",{className:"if-ws-reading-export if-ws-organization",attrs:{"aria-label":"Bitácora y tareas"},children:[heading,E("p",{text:"Contexto privado · datos ficticios en memoria. No hay calendario obligatorio, puntuación intelectual ni seguimiento automático de lectura."}),tabs,feedback,form,body]});
 let mode="journal",offset=0,closed=false,editing=false,composing=new Set();
 function button(label,onPress,owner=stage,variant="secondary"){const b=createButton({label,onPress,variant},doc);owner.addCleanup(()=>b.destroy());return b;}
 function clear(node,owner){for(const child of Array.from(node.children))scrub(child);owner.reset();node.replaceChildren();}
 function switchMode(next){if(editing||closed)return;mode=next;offset=0;render();}
 const journalTab=button("Bitácora",()=>switchMode("journal"),life),tasksTab=button("Tareas",()=>switchMode("tasks"),life);
 tabs.append(journalTab.element,tasksTab.element);
 function refreshTabs(){journalTab.update({disabled:editing});tasksTab.update({disabled:editing});journalTab.element.setAttribute("aria-pressed",String(mode==="journal"));tasksTab.element.setAttribute("aria-pressed",String(mode==="tasks"));}
 function render(){
  if(closed)return;clear(body,stage);refreshTabs();
  const snapshot=organization.exportState(),tasks=new Map(snapshot.tasks.map(t=>[t.id,t]));
  if(mode==="journal"){
   body.append(E("p",{text:"Reflexiones propias y eventos técnicos se distinguen explícitamente; el orden es de registro, no una cronología inferida."}),button("Registrar reflexión",()=>openForm("reflection"),stage,"primary").element);
   const rows=snapshot.journal.slice().reverse();
   if(!rows.length)body.append(E("p",{text:"Aún no hay entradas."}));
   offset=Math.min(offset,Math.max(0,Math.floor((rows.length-1)/20)*20));
   for(const row of rows.slice(offset,offset+20)){
    const article=E("article",{className:"if-ws-reading-export-item",attrs:{"data-journal-kind":row.kind}});
    if(row.kind==="reflection")article.append(E("h4",{text:"Reflexión propia"}),E("p",{text:row.body,className:"if-ws-organization-text"}),E("p",{className:"if-ws-kicker",text:"Entrada "+row.sequence+(row.day?" · Fecha declarada "+row.day:" · Sin fecha declarada")}));
    else article.append(E("h4",{text:"Evento técnico"}),E("p",{text:row.event==="taskCreated"?"Tarea creada":"Estado: "+labels[row.from]+" → "+labels[row.to]}),E("p",{className:"if-ws-kicker",text:"Entrada "+row.sequence+" · Tarea "+(tasks.get(row.taskId)?.data.title??"No disponible")+" (título vigente) · revisión "+row.taskRevision}));
    body.append(article);
   }
   pager(rows.length);
  }else{
   const rows=snapshot.tasks.slice().sort((a,b)=>Number(a.data.status==="archived")-Number(b.data.status==="archived")||(a.data.dueOn??"9999-12-31").localeCompare(b.data.dueOn??"9999-12-31")||a.id.localeCompare(b.id));
   body.append(E("p",{text:"Pendientes del proyecto, separados de las listas de tareas dentro de un escrito. Las fechas son opcionales y no generan alertas."}),button("Nueva tarea",()=>openForm("task"),stage,"primary").element);
   if(!rows.length)body.append(E("p",{text:"Aún no hay tareas."}));
   offset=Math.min(offset,Math.max(0,Math.floor((rows.length-1)/20)*20));
   for(const row of rows.slice(offset,offset+20)){
    const d=row.data,article=E("article",{className:"if-ws-reading-export-item",children:[E("h4",{text:d.title}),E("p",{text:labels[d.status]+(d.dueOn?" · "+d.dueOn:" · Sin fecha")})]});
    if(d.detail)article.append(E("p",{text:d.detail,className:"if-ws-organization-text"}));
    article.append(button("Editar tarea",()=>openForm("task",row)).element);
    body.append(article);
   }
   pager(rows.length);
  }
 }
 function pager(count){
  if(count<=20)return;
  const previous=button("Anteriores",()=>{offset-=20;render();}),next=button("Siguientes",()=>{offset+=20;render();});
  previous.update({disabled:offset===0});next.update({disabled:offset+20>=count});
  body.append(E("p",{text:(offset+1)+"–"+Math.min(count,offset+20)+" de "+count}),E("div",{className:"if-ws-reading-actions",children:[previous.element,next.element]}));
 }
 function openForm(kind,row=null){
  if(editing||closed)return;editing=true;body.hidden=true;form.hidden=false;refreshTabs();
  const base=organization.exportState().revision,fields=new Map();
  function field(label,tag,attrs,value){
   const input=E(tag,{className:"if-ui-input",attrs:{"aria-label":label,...attrs}});input.value=value??"";
   fields.set(label,input);form.append(E("label",{className:"if-ws-reading-field",children:[E("span",{text:label}),input]}));
   formLife.listen(input,"compositionstart",()=>{composing.add(input);sync();});formLife.listen(input,"compositionend",()=>{composing.delete(input);sync();});formLife.listen(input,"input",sync);return input;
  }
  const first=kind==="reflection"?field("Reflexión","textarea",{rows:5},""):field("Título de tarea","input",{type:"text"},row?.data.title);
  const detail=kind==="task"?field("Detalle de tarea (opcional)","textarea",{rows:3},row?.data.detail):null;
  const day=field(kind==="reflection"?"Fecha de reflexión (opcional)":"Fecha límite (opcional)","input",{type:"date"},kind==="task"?row?.data.dueOn:null);
  let status=null;
  if(row){status=E("select",{className:"if-ui-input",attrs:{"aria-label":"Estado de tarea"},children:TASK_STATES.map(s=>E("option",{text:labels[s],attrs:{value:s}}))});status.value=row.data.status;form.append(E("label",{children:[E("span",{text:"Estado de tarea"}),status]}));}
  const save=button(kind==="reflection"?"Guardar reflexión":"Guardar tarea",()=>{
   if(composing.size||!first.value.trim())return;
   try{
    if(kind==="reflection")organization.addReflection({expectedRevision:base,body:first.value,day:day.value||null});
    else if(row)organization.reviseTask({expectedRevision:base,id:row.id,expectedTaskRevision:row.revision,data:{title:first.value,detail:detail.value.trim()?detail.value:null,dueOn:day.value||null,status:status.value}});
    else organization.createTask({expectedRevision:base,id:allocateId(),title:first.value,detail:detail.value.trim()?detail.value:null,dueOn:day.value||null});
    finish("Registro guardado en memoria.");
   }catch(error){feedback.textContent=error?.code==="CONFLICT"?"El registro cambió; conserve su texto o cancele.":error?.code==="LIMIT"?"Límite local alcanzado; su texto sigue en el formulario.":"Revise el texto y las fechas.";}
  },formLife,"primary");
  const cancel=button("Cancelar edición",()=>{if(!composing.size)finish("Edición cancelada.");},formLife,"ghost");
  function sync(){save.update({disabled:!first.value.trim()||composing.size>0});cancel.update({disabled:composing.size>0});}
  form.append(E("div",{className:"if-ws-reading-actions",children:[save.element,cancel.element]}));sync();first.focus();feedback.textContent="";
 }
 function finish(message){clear(form,formLife);composing.clear();editing=false;form.hidden=true;body.hidden=false;render();feedback.textContent=message;heading.focus();}
 function destroy(){if(closed)return;closed=true;try{clear(form,formLife);clear(body,stage);scrub(element);}finally{try{formLife.dispose();}finally{try{stage.dispose();}finally{life.dispose();element.replaceChildren();element.remove();}}}}
 render();
 return Object.freeze({element,focus(){heading.focus();},canSuspend(){return !closed&&!editing&&!composing.size;},destroy});
}
