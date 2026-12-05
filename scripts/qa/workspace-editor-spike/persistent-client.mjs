import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createBlockSaveController} from "../../../js/workspace/application/block-save-controller.js";
import {equalRepositoryPayload as equal} from "../../../js/workspace/application/workspace-repository-contract.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";
const root=document.getElementById("spike"),feedback=document.getElementById("consult");
const capability=document.querySelector('meta[name="workspace-capability"]').content;
const scope={scopeKind:"project",projectId:"p"};
const canonical=({lastOperationId,updatedAt,...b})=>b;
async function api(url,op){
 const response=await fetch(url,{method:op?"POST":"GET",headers:{"x-workspace-lab":capability,...(op?{"content-type":"application/json"}:{})},...(op?{body:JSON.stringify(op)}:{})});
 const data=await response.json();if(!response.ok)throw Object.assign(new Error(data.code??"ACK_UNKNOWN"),{code:data.code??"ACK_UNKNOWN"});return data;
}
const initial=await api("/api/page");
if(!initial.writable||initial.page.id!=="a")throw Error("Fixture not editable");
const model=createBlockDocument({pageId:"a",scope,initial:initial.blocks.map(canonical)});
const controller=createBlockSaveController({session:{saveBlock:op=>api("/api/save",op),close(){}},scope,pageId:"a",confirmed:initial.blocks,allocateOperationId:()=>crypto.randomUUID(),
 // Explicit save only. Do not schedule network writes while typing.
 scheduler:{now:()=>Date.now(),set:()=>0,clear:()=>{}}});
const ui=createTiptapEditorUI({model,allocateId:()=>crypto.randomUUID(),contentOnly:true});
root.append(ui.element);ui.mount();
const save=document.createElement("button");save.textContent="Guardar contenido";root.insertBefore(save,ui.element);
const copy=document.createElement("textarea");copy.hidden=true;copy.readOnly=true;copy.setAttribute("aria-label","Borrador para recuperar");root.append(copy);
let busy=false,dirty=false;
const baseline=new Map(initial.blocks.map(b=>[b.id,b]));
function diff(){
 const records=model.snapshot();
 if(records.length!==baseline.size)throw Error("Cambios estructurales no guardables.");
 const changed=[];
 for(const b of records){
  const old=baseline.get(b.id);
  if(!old||["pageId","rank","type","typeVersion","status","schemaVersion"].some(k=>b[k]!==old[k]))throw Error("Cambios estructurales no guardables.");
  if(!equal(b.payload,old.payload))changed.push(b);
 }
 return changed;
}
function showDraft(message){feedback.textContent=message;copy.value=JSON.stringify(model.snapshot(),null,2);copy.hidden=false;}
root.addEventListener("input",()=>{dirty=true;});
window.addEventListener("beforeunload",e=>{if(busy||dirty||controller.status().pending){e.preventDefault();e.returnValue="";}});
save.addEventListener("click",async()=>{
 if(busy||!ui.canSuspend())return;
 busy=true;save.disabled=true;
 try{
  // Prevent edits during explicit save; do not remount the editor.
  ui.element.inert=true;
  const changed=diff();
  for(const b of changed)controller.stage(b.id,b.payload);
  if(!await controller.flushAll()){showDraft("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.");return;}
  for(const b of changed){const record=controller.comparison(b.id).confirmed;baseline.set(b.id,{...b,payload:record.payload,revision:record.revision});}
  dirty=false;copy.hidden=true;feedback.textContent="Contenido guardado en el emulador.";
 }catch(e){showDraft("No se pudo guardar. Borrador conservado.");}
 finally{ui.element.inert=false;save.disabled=false;busy=false;}
});
document.getElementById("theme").addEventListener("change",e=>root.dataset.profileShell=e.target.value);
document.getElementById("light").addEventListener("change",e=>root.dataset.theme=e.target.value);
