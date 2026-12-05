import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createBlockSaveController} from "../../../js/workspace/application/block-save-controller.js";
import {equalRepositoryPayload as equal} from "../../../js/workspace/application/workspace-repository-contract.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";
import {createButton} from "../../../js/shared/ui/button.js";
const root=document.getElementById("spike"),feedback=document.getElementById("consult");
const capability=document.querySelector('meta[name="workspace-capability"]').content;
const scope={scopeKind:"project",projectId:"p"};
const canonical=({lastOperationId,updatedAt,...b})=>b;
async function api(url,op){
 const response=await fetch(url,{method:op?"POST":"GET",headers:{"x-workspace-lab":capability,...(op?{"content-type":"application/json"}:{})},...(op?{body:JSON.stringify(op)}:{})});
 const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.code??"ACK_UNKNOWN"),{code:data.code??"ACK_UNKNOWN"});return data;
}
const selector=document.createElement("select");selector.id="persistent-page";selector.setAttribute("aria-label","Página de investigación");selector.className="if-ui-input";
for(const [id,label] of [["a","Reflexión"],["b","Hipótesis"]]){const option=document.createElement("option");option.value=id;option.textContent=label;selector.append(option);}
const nav=document.createElement("label");nav.htmlFor=selector.id;nav.textContent="Página ";nav.append(selector);root.insertBefore(nav,feedback);
const copy=document.createElement("textarea");copy.hidden=true;copy.readOnly=true;copy.setAttribute("aria-label","Borrador para recuperar");copy.className="if-ui-input";root.append(copy);
const host=document.createElement("div");root.insertBefore(host,copy);
let active=null,busy=false;
function build(initial){
 if(!initial.writable||!["a","b"].includes(initial.page.id))throw Error("Fixture not editable");
 const pageId=initial.page.id,model=createBlockDocument({pageId,scope,initial:initial.blocks.map(canonical)});
 const controller=createBlockSaveController({session:{saveBlock:op=>api("/api/save",op),close(){}},scope,pageId,confirmed:initial.blocks,allocateOperationId:()=>crypto.randomUUID(),
  scheduler:{now:()=>Date.now(),set:()=>0,clear:()=>{}}});
 const ui=createTiptapEditorUI({model,allocateId:()=>crypto.randomUUID(),contentOnly:true});
 return {pageId,model,controller,ui,baseline:new Map(initial.blocks.map(b=>[b.id,b]))};
}
function diff(state){
 const {model,baseline}=state,records=model.snapshot();
 if(records.length!==baseline.size)throw Error("Cambios estructurales no guardables.");
 const changed=[];
 for(const b of records){
  const old=baseline.get(b.id);
  if(!old||["pageId","rank","type","typeVersion","status","schemaVersion"].some(k=>b[k]!==old[k]))throw Error("Cambios estructurales no guardables.");
  if(!equal(b.payload,old.payload))changed.push(b);
 }
 return changed;
}
function dirty(state){if(!state)return false;try{return !!state.controller.status().pending||diff(state).length>0;}catch{return true;}}
function showDraft(message){feedback.textContent=message;copy.value=JSON.stringify(active.model.snapshot(),null,2);copy.hidden=false;}
function setBusy(value){busy=value;save.update({disabled:value});selector.disabled=value;if(active)active.ui.element.inert=value;}
const save=createButton({label:"Guardar contenido",variant:"primary",onPress:()=>void saveContent()});
root.insertBefore(save.element,host);
function mount(next){
 host.append(next.ui.element);
 try{if(!next.ui.mount())throw Error("Editor no disponible.");}catch(e){next.ui.destroy();next.controller.close();throw e;}
 // Mount verified next editor before disposing previous, but hide the
 // previous one during this synchronous handoff; only one remains mounted.
 if(active){active.ui.destroy();active.controller.close();}
 active=next;selector.value=next.pageId;copy.hidden=true;
}
async function saveContent(){
 if(busy||!active||!active.ui.canSuspend())return;
 const state=active;setBusy(true);
 try{
  const changed=diff(state);
  for(const b of changed)state.controller.stage(b.id,b.payload);
  const confirmed=await state.controller.flushAll();
  // Even if another block failed, keep each independently confirmed base.
  for(const [id,old] of state.baseline){
   const record=state.controller.comparison(id).confirmed;
   state.baseline.set(id,{...old,payload:record.payload,revision:record.revision});
  }
  if(!confirmed){showDraft("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.");return;}
  copy.hidden=true;feedback.textContent="Contenido guardado en el emulador.";
 }catch(e){showDraft("No se pudo guardar. Borrador conservado.");}
 finally{setBusy(false);}
}
async function navigate(pageId){
 if(!active||busy||pageId===active.pageId)return;
 selector.value=active.pageId;
 if(!active.ui.canSuspend()||dirty(active)){showDraft("Guarde o recupere el borrador antes de cambiar de página.");return;}
 setBusy(true);
 try{
  const initial=await api("/api/page/"+pageId);
  if(initial.page.id!==pageId)throw Error("Página inesperada.");
  // Guard again before replacing the clean editor.
  if(dirty(active)||!active.ui.canSuspend())throw Error("Borrador pendiente.");
  const next=build(initial);mount(next);feedback.textContent="Página abierta.";
 }catch(e){feedback.textContent="No se pudo abrir la página; se conserva el editor actual.";}
 finally{setBusy(false);}
}
selector.addEventListener("change",()=>void navigate(selector.value));
window.addEventListener("beforeunload",e=>{if(busy||dirty(active)||active&&!active.ui.canSuspend()){e.preventDefault();e.returnValue="";}});
document.getElementById("theme").addEventListener("change",e=>root.dataset.profileShell=e.target.value);
document.getElementById("light").addEventListener("change",e=>root.dataset.theme=e.target.value);
setBusy(true);
try{mount(build(await api("/api/page/a")));}catch{feedback.textContent="No se pudo abrir el documento de prueba.";}finally{setBusy(!active);}
