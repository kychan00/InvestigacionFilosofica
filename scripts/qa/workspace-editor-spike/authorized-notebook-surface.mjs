import {createPresentationHost} from "../../../js/shared/ui/presentation-host.js";
import {createOverlayCoordinator} from "../../../js/shared/ui/overlay.js";
import {createScopeLifecycle} from "../../../js/shared/lifecycle/scope.js";
import {createAuthorizedNotebookCatalog} from "../../../js/workspace/application/unified-reference-catalog.js";
import {createAuthorizedNotebookSelectionConsultation} from "../../../js/workspace/application/notebook-consultation.js";
import {createAuthorizedNotebookConsultationView} from "../../../js/workspace/components/notebook-consultation-view.js";
import {createUnifiedReferencePicker} from "../../../js/workspace/components/unified-reference-picker.js";
import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createPageTree} from "../../../js/workspace/domain/page-tree.js";
import {createAuthorizedNotebookReadController} from "./authorized-notebook-read-controller.mjs";
import {createNotebookRevocationRecovery} from "./notebook-revocation-recovery.mjs";
import {createTiptapEditorUI} from "./editor-ui.mjs";
import {runNotebookCleanup} from "./notebook-cleanup.mjs";
import {createAuthorizedReadingView,createAuthorizedReadingBibliographyArticle} from "../../../js/workspace/components/reading-view.js";
import {clearRetiredReadingContent} from "../../../js/workspace/components/reading-private-dom.js";
import {createAuthorizedReadingWriteRecovery} from "../../../js/workspace/application/authorized-reading-write-recovery.js";
import {createAuthorizedReadingEditPanel} from "../../../js/workspace/components/authorized-reading-edit-panel.js";

// Shared visual surface; caller owns session creation and authentication.
export function mountAuthorizedNotebook({session,uid,scope,pageId="qa-page",labelText,fixtureEdit=null,endSession,endLabel="Cerrar sesión de prueba",readStatus="Lectura de prueba confirmada. Solo consulta.",onDispose=()=>{},existingModel=null,onSwitchAccount=null,onRevoked=null,initialRecovery=null,refreshToken=null,observeNetwork=false,onSwitchProject=null,projectLabel=null,includeReadings=false,fixtureReadingWrite=null}){
 const model=existingModel??createBlockDocument({scope,pageId});
 if(!existingModel)model.insert({id:"draft",type:"paragraph",payload:{content:[{text:"Borrador local independiente del cuaderno."}]}});
 if(model.pageId!==pageId||model.scope.scopeKind!==scope.scopeKind||model.scope.projectId!==scope.projectId)throw Error("Invalid local draft scope");
 const pages=createPageTree();pages.create({id:pageId,title:"Documento de prueba"});pages.create({id:"other",title:"Página ficticia vinculada"});
const catalog=createAuthorizedNotebookCatalog({uid,scope,pageId,pages,session});
const consultation=createAuthorizedNotebookSelectionConsultation({uid,scope,pageId,pages,session});
const root=document.getElementById("spike"),status=document.getElementById("consult"),life=createScopeLifecycle();
const container=document.createElement("section");
status.tabIndex=-1;
const main=document.createElement("div"),inlineSlot=document.createElement("div");
main.className="if-ws-notebook-main";inlineSlot.className="if-ws-inline";
 // PresentationHost validates slot ownership at construction, not at mount.
 main.append(inlineSlot);
let opened=null,disposed=false,reading=false,readController=null,readingView=null,editPanel=null,writeRecovery=null;
const editing=()=>!!writeRecovery&&!["idle","closed"].includes(writeRecovery.phase);
const readingSlot=document.createElement("div");readingSlot.className="if-ws-authorized-readings-slot";
function retireReadings(){const previous=readingView;readingView=null;const focused=readingSlot.contains(document.activeElement);
 try{previous?.destroy();}finally{readingSlot.replaceChildren();if(focused&&!disposed)status.focus({preventScroll:true});}}
function clearOpenedNode(item){if(!item)return;if(item.reading)clearRetiredReadingContent(item.node);else item.node.replaceChildren();}
function mountReadings(){
 if(!includeReadings||disposed||session.ended)return;
 const current=session.current;if(!current||disposed||session.ended)return;
 const next=createAuthorizedReadingView({session,onEdit:editPanel?ref=>{if(disposed||host.state||reading||readController?.state!=="ready"||!readController.online||!ui.canSuspend()||editing())return false;picker.close();search.setAttribute("aria-expanded","false");return editPanel.begin(ref);}:null,onConsult(row,opener){
  if(disposed||reading||readController?.state!=="ready"||session.ended||host.state||editing()||!ui.canSuspend())return false;
  try{if(session.current!==current||disposed||session.ended)return false;}catch{return false;}
  picker.close();search.setAttribute("aria-expanded","false");
  const node=createAuthorizedReadingBibliographyArticle(row);node.tabIndex=-1;
  const pending={node,saved:null,opener,reading:true};opened=pending;
  let accepted=false;
  try{
   host.measure(host.element.getBoundingClientRect().width);
   if(disposed||session.ended||session.current!==current||opened!==pending)return false;
   if(!host.open({id:"authorized-reading-bibliography",title:"Consulta bibliográfica",readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"inline",node,opener}))return false;
   if(disposed||session.ended||session.current!==current||opened!==pending)return false;
   accepted=true;node.focus();return true;
  }catch{return false;}finally{
   if(!accepted){clearOpenedNode(pending);if(opened===pending)opened=null;if(host.state?.id==="authorized-reading-bibliography")host.requestClose("invalidated");}
  }
 }});
 let attached=false;
 try{if(disposed||session.ended||session.current!==current||disposed)return;readingSlot.append(next.element);readingView=next;attached=true;}
 finally{if(!attached)next.destroy();}
}
const recovery=createNotebookRevocationRecovery(initialRecovery);
const ui=createTiptapEditorUI({model,onCandidate:candidate=>recovery.observe(candidate),allocateId:()=>{let id;do{id="qa-new-"+globalThis.crypto.randomUUID();}while(model.get(id));return id;}});
function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;life.listen(b,"click",fn);return b;}
const search=button("Buscar referencias autorizadas",()=>{
 if(disposed||readController?.state!=="ready"||reading||session.ended||host.state||editing())return;
 // Accessing current may synchronously revoke the session and retire the surface.
 let available=false;try{available=!!session.current;}catch{return;}
 if(!disposed&&available&&picker.open()&&!disposed&&!session.ended)search.setAttribute("aria-expanded","true");
});
search.disabled=true;search.setAttribute("aria-expanded","false");
const reload=button("Actualizar lectura autorizada",()=>{if(!editing())void load();});
const projectSwitch=onSwitchProject?button("Cambiar proyecto de prueba",()=>{if(!ui.canSuspend())return;onSwitchProject();}):null;
const renew=refreshToken?button("Renovar token de prueba",()=>{void Promise.resolve().then(refreshToken).catch(()=>{if(!disposed)status.textContent="No se pudo renovar la sesión de prueba.";});}):null;
const change=fixtureEdit?button("Simular edición de nota autorizada",()=>{fixtureEdit();void load();}):null;
const revoke=button(endLabel,()=>{
 if(onSwitchAccount){if(!ui.canSuspend())return;onSwitchAccount();return;}
 session.destroy();Promise.resolve().then(endSession).catch(()=>{if(!disposed)status.textContent="La consulta se retiró; cierre de autenticación no confirmado.";});
});
const picker=createUnifiedReferencePicker({catalog,onSelect:key=>{
 if(readController?.state!=="ready"||reading||session.ended||host.state||editing()||!ui.canSuspend())return false;
 const item=consultation.describe(key),node=createAuthorizedNotebookConsultationView(item),saved=ui.captureConsultationSelection();
 // The host retains no private title, body, details or selection descriptor.
 host.measure(host.element.getBoundingClientRect().width);
 if(!host.open({id:"authorized-inspection",title:"Consulta académica autorizada",readOnly:true,supportedModes:item.supportedModes,defaultMode:item.defaultMode,node,opener:search})){
  node.replaceChildren();return false;
 }
 opened={node,saved,opener:search};picker.close();search.setAttribute("aria-expanded","false");return true;
},onCancel(){picker.close();search.setAttribute("aria-expanded","false");search.focus();}});
const host=createPresentationHost({main,inlineSlot,coordinator:createOverlayCoordinator(),fallbackFocus:status,canLeaveMain:()=>ui.canSuspend(),onState:state=>{
 if(!state&&opened){const previous=opened;opened=null;clearOpenedNode(previous);
  if(previous.saved&&document.activeElement===previous.opener)ui.restoreConsultationSelection(previous.saved);
 }
 search.disabled=readController?.state!=="ready"||reading||session.ended||!!state;
}});
function scrub(reason){
 search.disabled=true;search.setAttribute("aria-expanded","false");
 const previous=opened;if(previous)previous.saved=null;
 runNotebookCleanup([
  ()=>picker.close(),
  ()=>retireReadings(),
  ()=>clearOpenedNode(previous),
  ()=>{if(previous&&host.state&&!host.requestClose("invalidated"))throw Error("Consultation retirement incomplete");if(opened===previous)opened=null;},
  ()=>{search.disabled=true;if(session.ended){if(projectSwitch)projectSwitch.disabled=true;reload.disabled=true;if(change)change.disabled=true;if(renew)renew.disabled=true;revoke.disabled=true;}},
  ()=>{status.textContent=reason==="refresh"?"Confirmando lectura autorizada…":reason==="offline"?"Sin conexión. Consultas retiradas; borrador local disponible.":"Consulta y resultados retirados.";}
 ]);
}
life.addCleanup(session.subscribeInvalidation(reason=>{
 let failed=false;
 try{scrub(reason);}catch{failed=true;container.hidden=true;}
 if(!disposed&&(reason==="owner"||failed)){
  if(onRevoked){container.hidden=true;onRevoked();}
  else if(failed&&!session.ended)session.destroy();
 }
}));
readController=createAuthorizedNotebookReadController({session,online:!observeNetwork||navigator.onLine!==false,onDenied:()=>{if(onRevoked&&!disposed){container.hidden=true;onRevoked();}},onState:state=>{
 if(disposed||session.ended)return;
 reading=state==="reading";
 reload.disabled=reading||state==="offline"||state==="denied";if(change)change.disabled=reload.disabled;
 search.disabled=state!=="ready"||!!host.state;
 if(state==="ready"){
  try{mountReadings();if(!disposed&&!session.ended)status.textContent=readStatus;}
  catch{if(!disposed){retireReadings();status.textContent="No se pudo presentar la consulta de lecturas.";}}
 }
 else if(state==="offline")status.textContent="Sin conexión. Consultas retiradas; borrador local disponible.";
 else if(state==="idle")status.textContent="Conexión disponible. Actualice la lectura para volver a consultar.";
 else if(state==="unavailable")status.textContent="Servidor no disponible. Actualice la lectura cuando vuelva la conexión.";
 else if(state==="denied")status.textContent="Acceso al proyecto no confirmado. Consultas retiradas.";
 else if(state==="failed")status.textContent="Lectura no disponible. No se conservaron resultados.";
 if(editPanel)editPanel.sync();
}});
function load(){return readController.load();}
function syncEditControls({restoreFocus=false}={}){if(disposed||session.ended)return;const busy=editing();reload.disabled=busy||reading||!readController.online||readController.state==="denied";search.disabled=busy||readController.state!=="ready"||!!host.state||!readingView;if(change)change.disabled=reload.disabled;if(projectSwitch)projectSwitch.disabled=busy;
 if(!busy&&!readingView&&!reading&&readController.online&&readController.state!=="denied")status.textContent="Actualice la lectura para volver a consultar.";
 if(restoreFocus)(readingSlot.querySelector("button:not([disabled])")??(!reload.disabled?reload:status)).focus({preventScroll:true});
}
if(fixtureReadingWrite!==null){
 if(!includeReadings||typeof fixtureReadingWrite!=="function")throw Error("Explicit reading fixture required");
 writeRecovery=createAuthorizedReadingWriteRecovery({session,write:fixtureReadingWrite,refresh:load});
 editPanel=createAuthorizedReadingEditPanel({session,recovery:writeRecovery,onChange:syncEditControls,canReview:()=>readController.online&&!["reading","denied"].includes(readController.state)});
}
const label=document.createElement("p");label.textContent=labelText;
const controls=document.createElement("div");controls.className="if-ws-editor-tools";controls.append(...(projectSwitch?[projectSwitch]:[]),search,reload,...(change?[change]:[]),...(renew?[renew]:[]),revoke);
const recoveredPanel=document.createElement("section");recoveredPanel.setAttribute("aria-label","Recuperación privada de edición interrumpida");
if(initialRecovery){
 const heading=document.createElement("h3");heading.textContent="Edición interrumpida · revisión manual";
 const message=document.createElement("p");message.textContent="Se conserva evidencia disponible, no una edición confirmada. Puede copiarla manualmente. Parte de una composición sin confirmar podría faltar.";
 const field=document.createElement("textarea");field.readOnly=true;field.rows=6;field.setAttribute("aria-label","Evidencia de edición interrumpida");field.value=JSON.stringify(initialRecovery,null,2);
 const discard=button("Descartar evidencia de recuperación",()=>{recovery.discard();field.value="";recoveredPanel.replaceChildren();recoveredPanel.hidden=true;});
 recoveredPanel.append(heading,message,field,discard);
}else recoveredPanel.hidden=true;
main.prepend(controls,picker.element,recoveredPanel,ui.element,...(editPanel?[editPanel.element]:[]),...(includeReadings?[readingSlot]:[]));if(projectLabel){const projectHeading=document.createElement("h2");projectHeading.textContent=projectLabel;container.append(projectHeading);}container.append(label,host.element);root.append(container);try{if(!ui.mount()||!host.mount())throw Error("QA mount unavailable");}catch(error){destroy();throw error;}
life.listen(document.getElementById("theme"),"change",e=>root.dataset.profileShell=e.target.value);
life.listen(document.getElementById("light"),"change",e=>root.dataset.theme=e.target.value);
 function destroy(){
  if(disposed)return;
  disposed=true;
  // Conceal first; independent cleanup steps must run even if a component throws.
  container.hidden=true;
  const editable=ui.element.querySelector(".tiptap");
  const fields=[...container.querySelectorAll("textarea"),...ui.element.querySelectorAll("input")];
  runNotebookCleanup([
   ()=>readController.destroy(),
   ()=>editPanel?.destroy(),
   ()=>{for(const field of fields)field.value="";},
   ()=>recoveredPanel.replaceChildren(),
   ()=>scrub("closed"),
   ()=>session.destroy(),
   ()=>picker.destroy(),
   ()=>ui.destroy(),
   ()=>{for(const field of fields)field.value="";},
   ()=>editable?.replaceChildren(),
   ()=>ui.element.replaceChildren(),
   ()=>host.destroy(),
   ()=>container.remove(),
   ()=>life.dispose(),
   onDispose
  ]);
 }
life.listen(window,"pagehide",destroy,{once:true});
if(observeNetwork){
 life.listen(window,"offline",()=>{if(!disposed&&!session.ended)readController.disconnect();});
 life.listen(window,"online",()=>{if(!disposed&&!session.ended)readController.reconnect();});
}
if(readController.online)void load();else readController.disconnect();
return Object.freeze({destroy,canLeave:()=>!disposed&&!editing()&&ui.canSuspend(),captureRecovery:(forced=false)=>recovery.capture(forced&&!ui.isReady()),get model(){return model;}});
}
