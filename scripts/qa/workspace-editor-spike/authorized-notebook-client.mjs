import {createPresentationHost} from "../../../js/shared/ui/presentation-host.js";
import {createOverlayCoordinator} from "../../../js/shared/ui/overlay.js";
import {createScopeLifecycle} from "../../../js/shared/lifecycle/scope.js";
import {createEmulatorNotebookReadSession} from "../../../js/workspace/application/notebook-projection.js";
import {createAuthorizedNotebookCatalog} from "../../../js/workspace/application/unified-reference-catalog.js";
import {createAuthorizedNotebookSelectionConsultation} from "../../../js/workspace/application/notebook-consultation.js";
import {createAuthorizedNotebookConsultationView} from "../../../js/workspace/components/notebook-consultation-view.js";
import {createUnifiedReferencePicker} from "../../../js/workspace/components/unified-reference-picker.js";
import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createPageTree} from "../../../js/workspace/domain/page-tree.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";

// Browser fixture of the authorized port, not Firebase Auth or server evidence.
// Keep the editable document independent of the private catalogue.
const uid="authorized-lab",scope={scopeKind:"project",projectId:"qa-project"},pageId="qa-page";
const model=createBlockDocument({scope,pageId});
model.insert({id:"draft",type:"paragraph",payload:{content:[{text:"Borrador local independiente del cuaderno."}]}});
const pages=createPageTree();pages.create({id:pageId,title:"Documento de prueba"});pages.create({id:"other",title:"Página ficticia vinculada"});
const work={id:"w",title:"Obra autorizada ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book"};
let notes=[{id:"n",...newResearchNote(work,{type:"quote",title:"Nota autorizada ficticia",body:"Literal privado ficticio QA.",locator:{type:"page",value:"12"}})}];
const part=records=>({records,fromCache:false,hasPendingWrites:false});
const project={id:scope.projectId,exists:true,fromCache:false,hasPendingWrites:false};
let context={uid,emailVerified:true,epoch:"fixture-one"},ownerChange=null;
const driver={environment:"emulator",readContext:()=>context,subscribeOwnerChange(fn){ownerChange=fn;return()=>{ownerChange=null;};},
 async readBundle(request,{signal}={}){
  if(signal?.aborted||!context)throw Error("Fixture closed");
  return {uid,epoch:request.epoch,projectId:scope.projectId,library:part([work]),works:part([work]),notes:part(notes),projectBefore:project,projectAfter:project};
 }};
const session=createEmulatorNotebookReadSession({uid,scope,driver});
const catalog=createAuthorizedNotebookCatalog({uid,scope,pageId,pages,session});
const consultation=createAuthorizedNotebookSelectionConsultation({uid,scope,pageId,pages,session});
const root=document.getElementById("spike"),status=document.getElementById("consult"),life=createScopeLifecycle();
status.tabIndex=-1;
const main=document.createElement("div"),inlineSlot=document.createElement("div");
main.className="if-ws-notebook-main";inlineSlot.className="if-ws-inline";
let serial=0,opened=null,disposed=false,reading=false;
const ui=createTiptapEditorUI({model,allocateId:()=>"qa-new-"+(++serial)});
function button(label,fn){const b=document.createElement("button");b.type="button";b.textContent=label;life.listen(b,"click",fn);return b;}
const search=button("Buscar referencias autorizadas",()=>{if(!reading&&!session.ended&&session.current&&!host.state){picker.open();search.setAttribute("aria-expanded","true");}});
search.disabled=true;search.setAttribute("aria-expanded","false");
const reload=button("Actualizar lectura autorizada",()=>{void load();});
const change=button("Simular edición de nota autorizada",()=>{notes=notes.map(n=>({...n,body:"Literal privado ficticio QA actualizado."}));void load();});
const revoke=button("Simular fin de sesión autorizada",()=>{context=null;ownerChange?.();});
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
 if(session.ended){reload.disabled=true;change.disabled=true;revoke.disabled=true;}
 status.textContent=reason==="refresh"?"Confirmando lectura autorizada…":"Consulta y resultados retirados.";
}
life.addCleanup(session.subscribeInvalidation(scrub));
async function load(){
 if(disposed||reading||session.ended)return;
 reading=true;reload.disabled=true;change.disabled=true;
 try{await session.read();if(!disposed&&!session.ended){status.textContent="Lectura de prueba confirmada. Solo consulta.";search.disabled=!!host.state;}}
 catch{if(!disposed)status.textContent="Lectura no disponible. No se conservaron resultados.";}
 finally{reading=false;if(!disposed&&!session.ended){reload.disabled=false;change.disabled=false;}}
}
const label=document.createElement("p");label.textContent="Fixture visual del puerto autorizado · sin Firebase real ni datos privados.";
const controls=document.createElement("div");controls.className="if-ws-editor-tools";controls.append(search,reload,change,revoke);
main.append(controls,picker.element,ui.element,inlineSlot);root.append(label,host.element);ui.mount();host.mount();
life.listen(document.getElementById("theme"),"change",e=>root.dataset.profileShell=e.target.value);
life.listen(document.getElementById("light"),"change",e=>root.dataset.theme=e.target.value);
life.listen(window,"pagehide",()=>{disposed=true;scrub("closed");session.destroy();try{picker.destroy();}finally{try{ui.destroy();}finally{host.destroy();life.dispose();}}},{once:true});
void load();
