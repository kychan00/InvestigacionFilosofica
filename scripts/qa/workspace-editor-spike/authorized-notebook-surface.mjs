import {createPresentationHost} from "../../../js/shared/ui/presentation-host.js";
import {createOverlayCoordinator} from "../../../js/shared/ui/overlay.js";
import {createScopeLifecycle} from "../../../js/shared/lifecycle/scope.js";
import {createAuthorizedNotebookCatalog} from "../../../js/workspace/application/unified-reference-catalog.js";
import {createAuthorizedNotebookSelectionConsultation} from "../../../js/workspace/application/notebook-consultation.js";
import {createAuthorizedNotebookConsultationView} from "../../../js/workspace/components/notebook-consultation-view.js";
import {createUnifiedReferencePicker} from "../../../js/workspace/components/unified-reference-picker.js";
import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createPageTree} from "../../../js/workspace/domain/page-tree.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";

// Shared visual surface; caller owns session creation and authentication.
export function mountAuthorizedNotebook({session,uid,scope,pageId="qa-page",labelText,fixtureEdit=null,endSession,endLabel="Cerrar sesión de prueba",readStatus="Lectura de prueba confirmada. Solo consulta.",onDispose=()=>{},existingModel=null,onSwitchAccount=null}){
 const model=existingModel??createBlockDocument({scope,pageId});
 if(!existingModel)model.insert({id:"draft",type:"paragraph",payload:{content:[{text:"Borrador local independiente del cuaderno."}]}});
 if(model.pageId!==pageId||model.scope.scopeKind!==scope.scopeKind||model.scope.projectId!==scope.projectId)throw Error("Invalid local draft scope");
 const pages=createPageTree();pages.create({id:pageId,title:"Documento de prueba"});pages.create({id:"other",title:"Página ficticia vinculada"});
const catalog=createAuthorizedNotebookCatalog({uid,scope,pageId,pages,session});
const consultation=createAuthorizedNotebookSelectionConsultation({uid,scope,pageId,pages,session});
const root=document.getElementById("spike"),status=document.getElementById("consult"),life=createScopeLifecycle();
status.tabIndex=-1;
const main=document.createElement("div"),inlineSlot=document.createElement("div");
main.className="if-ws-notebook-main";inlineSlot.className="if-ws-inline";
let opened=null,disposed=false,reading=false;
const ui=createTiptapEditorUI({model,allocateId:()=>{let id;do{id="qa-new-"+globalThis.crypto.randomUUID();}while(model.get(id));return id;}});
function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;life.listen(b,"click",fn);return b;}
const search=button("Buscar referencias autorizadas",()=>{if(!reading&&!session.ended&&session.current&&!host.state){picker.open();search.setAttribute("aria-expanded","true");}});
search.disabled=true;search.setAttribute("aria-expanded","false");
const reload=button("Actualizar lectura autorizada",()=>{void load();});
const change=fixtureEdit?button("Simular edición de nota autorizada",()=>{fixtureEdit();void load();}):null;
const revoke=button(endLabel,()=>{
 if(onSwitchAccount){if(!ui.canSuspend())return;onSwitchAccount();return;}
 session.destroy();Promise.resolve().then(endSession).catch(()=>{if(!disposed)status.textContent="La consulta se retiró; cierre de autenticación no confirmado.";});
});
const picker=createUnifiedReferencePicker({catalog,onSelect:key=>{
 if(reading||session.ended||host.state||!ui.canSuspend())return false;
 const item=consultation.describe(key),node=createAuthorizedNotebookConsultationView(item),saved=ui.captureConsultationSelection();
 // The host retains no private title, body, details or selection descriptor.
 host.measure(host.element.getBoundingClientRect().width);
 if(!host.open({id:"authorized-inspection",title:"Consulta académica autorizada",readOnly:true,supportedModes:item.supportedModes,defaultMode:item.defaultMode,node,opener:search})){
  node.replaceChildren();return false;
 }
 opened={node,saved};picker.close();search.setAttribute("aria-expanded","false");return true;
},onCancel(){picker.close();search.setAttribute("aria-expanded","false");search.focus();}});
const host=createPresentationHost({main,inlineSlot,coordinator:createOverlayCoordinator(),fallbackFocus:status,canLeaveMain:()=>ui.canSuspend(),onState:state=>{
 if(!state&&opened){const previous=opened;opened=null;previous.node.replaceChildren();
  if(previous.saved&&document.activeElement===search)ui.restoreConsultationSelection(previous.saved);
 }
 search.disabled=reading||session.ended||!!state;
}});
function scrub(reason){
 picker.close();search.setAttribute("aria-expanded","false");search.disabled=true;
 if(opened){opened.node.replaceChildren();opened.saved=null;host.requestClose("invalidated");}
 search.disabled=true;
 if(session.ended){reload.disabled=true;if(change)change.disabled=true;revoke.disabled=true;}
 status.textContent=reason==="refresh"?"Confirmando lectura autorizada…":"Consulta y resultados retirados.";
}
life.addCleanup(session.subscribeInvalidation(scrub));
async function load(){
 if(disposed||reading||session.ended)return;
 reading=true;reload.disabled=true;if(change)change.disabled=true;
 try{await session.read();if(!disposed&&!session.ended){status.textContent=readStatus;search.disabled=!!host.state;}}
 catch{if(!disposed)status.textContent="Lectura no disponible. No se conservaron resultados.";}
 finally{reading=false;if(!disposed&&!session.ended){reload.disabled=false;if(change)change.disabled=false;}}
}
const label=document.createElement("p");label.textContent=labelText;
const controls=document.createElement("div");controls.className="if-ws-editor-tools";controls.append(search,reload,...(change?[change]:[]),revoke);
main.append(controls,picker.element,ui.element,inlineSlot);const container=document.createElement("section");container.append(label,host.element);root.append(container);ui.mount();host.mount();
life.listen(document.getElementById("theme"),"change",e=>root.dataset.profileShell=e.target.value);
life.listen(document.getElementById("light"),"change",e=>root.dataset.theme=e.target.value);
function destroy(){if(disposed)return;disposed=true;scrub("closed");session.destroy();try{picker.destroy();}finally{try{ui.destroy();}finally{host.destroy();container.remove();life.dispose();onDispose();}}}
life.listen(window,"pagehide",destroy,{once:true});
void load();return Object.freeze({destroy,canLeave:()=>!disposed&&ui.canSuspend(),get model(){return model;}});
}
