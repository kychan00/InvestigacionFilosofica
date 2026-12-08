import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {createField} from "../../shared/ui/field.js";
import {createPageTreeView} from "../../shared/ui/page-tree.js";
import {createPageTree} from "../domain/page-tree.js";
import {PAGE_TEMPLATES,pageTemplate,pageIcon} from "../domain/page-templates.js";
import {createBlockDocument} from "../domain/block-document.js";
import {createBlockPreview} from "../components/block-preview.js";
import {createNativeBlockEditor} from "../components/native-block-editor.js";
import {createNativeEditorSession} from "../application/native-editor-session.js";
import {createBlockSaveController} from "../application/block-save-controller.js";
import {equalRepositoryPayload as equal} from "../application/workspace-repository-contract.js";

// Compose the existing model, editor and save controller over the same
// repository contract as the persistent emulator. No local data substitute.
export function createPersistentPagesView({context,openSession,contextLabel,ownerSignal,richFactory=null,allocateId=()=>crypto.randomUUID()},doc=globalThis.document){
 const life=createScopeLifecycle(),renderLife=createScopeLifecycle(),editorLife=createScopeLifecycle();
 life.addCleanup(()=>renderLife.dispose());life.addCleanup(()=>editorLife.dispose());
 const E=(tag,props)=>el(tag,props,doc),scope=context.projectId?{scopeKind:"project",projectId:context.projectId}:{scopeKind:"personal"};
 const element=E("section",{className:"if-ws-pages"}),status=E("p",{className:"if-ws-kicker",attrs:{role:"status","aria-live":"polite"}}),
 treeSlot=E("div",{className:"if-ws-page-body"}),editorSlot=E("div",{className:"if-ws-page-detail"});
 const navigation=E("div",{className:"if-ws-view"});
 treeSlot.append(navigation,editorSlot);element.append(E("p",{className:"if-ws-kicker",text:contextLabel}),status,treeSlot);
 let session=null,tree=null,treeRevision=0,writable=false,active=null,busy=false,uncertain=false,needsActivation=false,activationId=null;
 const live=()=>!life.disposed&&!context.signal.aborted&&!ownerSignal.aborted;
 function own(button,which=life){which.addCleanup(()=>button.destroy());return button;}
 const button=(label,fn,which=life,variant="secondary")=>own(createButton({label,onPress:()=>{if(live())fn();},variant},doc),which);
 const title= createField({id:"if-ws-persistent-page-title",label:"Título de la nueva página"},doc);life.addCleanup(()=>title.destroy());
 const template=E("select",{className:"if-ui-input",attrs:{"aria-label":"Plantilla de página"},children:PAGE_TEMPLATES.map(t=>E("option",{text:t.label,attrs:{value:t.id}}))});
 const create=button("Nueva página",()=>void newPage(null),life,"primary"),sub=button("Nueva subpágina",()=>void newPage(active?.snapshot.page.id));
 const activate=button("Activar páginas de esta investigación",()=>void activateScope(),life,"primary");
 const save=button("Guardar cambios",()=>void saveChanges(false),life,"primary"),retry=button("Reintentar guardado pendiente",()=>void saveChanges(true));
 const inspect=button("Revisar estado confirmado",()=>void inspectRemote());
 const copy=button("Seleccionar borrador para copiar",()=>showDraft());
 const discard=button("Abrir versión confirmada y descartar borrador",()=>void discardReviewed(),life,"danger");
 const recovery=E("textarea",{className:"if-ui-input",attrs:{readonly:true,hidden:true,rows:6,"aria-label":"Borrador recuperable"}});
 const comparison=E("div",{className:"if-ws-view",attrs:{hidden:true}});
 const controls=E("div",{className:"if-ws-page-actions",children:[save.element,retry.element,inspect.element,copy.element,discard.element]});
 element.append(controls,recovery,comparison);
 function report(message){if(live())status.textContent=message;}
 function changed(){
  if(!active?.controller)return false;
  if(!active.ui)return false;
  if(!active.ui.isReady())return true;
  return active.model.snapshot().some(b=>!equal(b.payload,active.controller.comparison(b.id).confirmed.payload))||active.controller.status().pending>0;
 }
 function canSuspend(){if(busy||uncertain||changed()){report("Guarde o revise los cambios pendientes antes de continuar.");return false;}return true;}
 function refresh(){
  if(!live())return;
  const dirty=changed(),pending=active?.controller?.status().pending??0,available=!!active?.controller;
  save.update({disabled:busy||uncertain||!available||!dirty});
  retry.update({disabled:busy||uncertain||!pending||!active?.controller?.status().blocks.some(b=>["offline","error"].includes(b.state))});
  inspect.update({disabled:busy||!session});
  copy.update({disabled:busy||!available||!dirty});
  discard.update({disabled:busy||!active||comparison.hidden});
  activate.element.hidden=!needsActivation;
  activate.update({disabled:busy||!needsActivation});
  create.update({disabled:busy||uncertain||!writable||dirty});
  sub.element.hidden=session?.capabilities?.flatPages===true;
  template.hidden=session?.capabilities?.flatPages===true;
  if(template.hidden)template.value="free";
  sub.update({disabled:busy||uncertain||!writable||dirty||!active||sub.element.hidden});
  active?.ui?.setStructureBlocked?.(dirty||busy||uncertain);
  editorSlot.inert=busy;title.update({disabled:busy||!writable});template.disabled=busy||!writable;
 }
 async function run(fn,{mutation=false}={}){
  if(!live()||busy)return false;busy=true;refresh();
  try{await fn();return true;}catch(error){
   if(!live())return false;
   if(mutation&&error?.code==="ACK_UNKNOWN")uncertain=true;
   if(error?.code==="NOT_ACTIVATED"){needsActivation=true;writable=false;report("Active las páginas de esta investigación para comenzar.");}
   else report(error?.code==="CONFLICT"?"La versión confirmada cambió. Conserve el borrador y revise el estado.":error?.code==="ACK_UNKNOWN"?"Resultado no confirmado. Revise el estado antes de continuar.":"No se pudo completar la operación. Los cambios locales no se han confirmado.");
   return false;
  }finally{busy=false;refresh();}
 }
 function clearComparison(){reviewed=null;comparison.hidden=true;comparison.replaceChildren();recovery.value="";recovery.hidden=true;}
 function clearEditor(){
  editorLife.reset();if(active?.controller)active.controller.close({discardPending:true});
  active=null;editorSlot.replaceChildren();clearComparison();
 }
 function modelFor(snapshot){return createBlockDocument({pageId:snapshot.page.id,scope,initial:snapshot.blocks.map(({lastOperationId,updatedAt,...b})=>b)});}
 function install(snapshot){
  if(!live())return;
  const model=modelFor(snapshot);
  clearEditor();
  const state={snapshot,model,ui:null,controller:null,candidate:null};active=state;
  editorSlot.append(E("h3",{text:snapshot.page.title}));
  if(snapshot.writable&&snapshot.visible&&!model.readOnly){
   state.controller=createBlockSaveController({session:{saveBlock:op=>session.saveBlock(op),close(){}},scope,pageId:snapshot.page.id,confirmed:snapshot.blocks,allocateOperationId:allocateId});
   state.controller.setAutoSaveEnabled(false);
   const options={model,allocateId,allowedStructure:session.capabilities?.structure,onStructure:intent=>void changeStructure(intent),onEditorStatus:()=>{if(active===state&&state.ui)refresh();}};
   if(typeof richFactory==="function"){
    try{
     state.ui=richFactory({...options,contentOnly:true,persistentProfile:true,onCandidate:event=>{if(active===state&&live())state.candidate=event;}},doc);
     editorSlot.append(state.ui.element);
     if(state.ui.mount()!==true)throw Error("Editor no disponible");
    }catch{
     // Fallback only during initial mount, before any user interaction.
     state.ui?.destroy();state.ui=null;
    }
   }
   if(!state.ui){state.ui=createNativeBlockEditor(options,doc);editorSlot.append(state.ui.element);}
   editorLife.addCleanup(()=>state.ui.destroy());
  }else editorSlot.append(E("p",{text:"Página de solo lectura."}),createBlockPreview(model,doc));
  refresh();
 }
 function renderTree(){
  renderLife.reset();navigation.replaceChildren();
  const treeView=tree?createPageTreeView({roots:tree.children(),children:id=>tree.children(id),selectedId:active?.snapshot.page.id??null,onSelect:id=>void select(id),expanded:new Set(tree.snapshot().map(p=>p.id)),iconFor:p=>pageIcon(p.icon).glyph},doc):null;
  if(treeView){renderLife.addCleanup(()=>treeView.destroy());navigation.append(treeView.element);}
  navigation.append(title.element,template,create.element,sub.element,activate.element);
  refresh();
 }
 async function loadTree(){
  const result=await session.readTree();if(!live())return;
  tree=createPageTree(result.pages);treeRevision=result.treeRevision;writable=result.writable===true;needsActivation=false;
  renderTree();
 }
 async function select(id){
  if(!canSuspend()||!tree?.visible(id))return;
  await run(async()=>{const snapshot=await session.readPage(id);if(!live())return;install(snapshot);renderTree();report("Página consultada en el servidor.");});
 }
 async function initialize(){
  await run(async()=>{session=await openSession({scope,signal:context.signal});if(!live()){session?.close();session=null;return;}await loadTree();if(!live())return;report(session.capabilities?.flatPages?"Seleccione o cree una página libre. Guardado directo en Firebase.":"Seleccione o cree una página.");});
  if(live())renderTree();
 }
 async function activateScope(){
  if(!needsActivation||!session)return;
  activationId??=allocateId();
  await run(async()=>{await session.activate(activationId);await loadTree();if(!live())return;activationId=null;uncertain=false;report("Páginas activadas.");},{mutation:true});
 }
 async function newPage(parentPageId){
  if(parentPageId===undefined||!canSuspend()||!writable||!title.input.value.trim())return;
  const id=allocateId(),templateId=template.value,op={operationId:allocateId(),expectedTreeRevision:treeRevision,intent:{kind:"create",id,title:title.input.value.trim(),parentPageId,beforeId:null,templateId,icon:"page",blockIds:pageTemplate(templateId).sections.map(()=>allocateId())}};
  await run(async()=>{await session.mutateTree(op);uncertain=true;await loadTree();if(!live())return;const snapshot=await session.readPage(id);if(!live())return;install(snapshot);renderTree();uncertain=false;title.update({value:""});report("Página creada y confirmada.");},{mutation:true});
 }
 function structuralIntent(i){
  switch(i.kind){
   case "insert":return {kind:"insert",newId:i.newId??allocateId(),type:i.type,beforeId:i.beforeId??null};
   case "duplicate":return {kind:"duplicate",id:i.id,newId:i.newId??allocateId()};
   case "split":return {kind:"split",id:i.id,newId:i.newId??allocateId(),offset:i.offset};
   case "join":return {kind:"join",id:i.id,followingId:i.followingId};
   case "move":return {kind:"move",id:i.id,beforeId:i.beforeId??null};
   case "archive":case "restore":return {kind:i.kind,id:i.id};
   case "convertSlash":return {kind:i.kind,id:i.id,type:i.type};
   default:throw Error("Operación no disponible");
  }
 }
 async function changeStructure(intent){
  if(!active?.controller||!canSuspend())return;
  if(session.capabilities?.structure&&!session.capabilities.structure.includes(intent.kind)){report("Esta operación no está disponible en el plan gratuito. Puede insertar o archivar bloques.");return;}
  const state=active,op={operationId:allocateId(),pageId:state.snapshot.page.id,expectedStructureRevision:state.snapshot.structureRevision,expectedRevisions:state.model.snapshot().map(b=>({id:b.id,revision:state.controller.comparison(b.id).confirmed.revision})),intent:structuralIntent(intent)};
  await run(async()=>{await session.mutateStructure(op);uncertain=true;const snapshot=await session.readPage(op.pageId);if(!live())return;install(snapshot);uncertain=false;report("Estructura guardada.");},{mutation:true});
 }
 async function saveChanges(retrying){
  if(!active?.controller||uncertain||!active.ui.isReady())return;
  const state=active;
  await run(async()=>{
   for(const b of state.model.snapshot()){
    const current=state.controller.comparison(b.id);
    if(!equal(b.payload,current.draft??current.confirmed.payload))state.controller.stage(b.id,b.payload);
   }
   if(retrying)for(const item of state.controller.status().blocks)if(["offline","error"].includes(item.state))await state.controller.retry(item.id);
   if(!await state.controller.flushAll()){if(live())report("Guardado no confirmado. Conserve el borrador y revise el estado.");return;}
   if(live()){clearComparison();report("Cambios guardados y confirmados.");}
  });
 }
 function showDraft(){
  if(!active?.controller)return;
  const native=createNativeEditorSession(active.model);
  recovery.value=JSON.stringify({scope,pageId:active.snapshot.page.id,blocks:active.model.snapshot(),unapplied:native.pendingIds().map(id=>({id,text:native.value(id)})),...(active.candidate?{candidate:active.candidate}:{})},null,2);
  recovery.hidden=false;recovery.focus();recovery.select();
 }
 let reviewed=null;
 async function inspectRemote(){
  if(!session)return;
  await run(async()=>{
   await loadTree();if(!live())return;
   if(!active){uncertain=false;report("Árbol confirmado. Revise la lista antes de volver a crear.");return;}
   const latest=await session.readPage(active.snapshot.page.id);if(!live())return;
   reviewed=latest;comparison.replaceChildren(E("h3",{text:"Versión confirmada actual"}),createBlockPreview(modelFor(latest),doc));comparison.hidden=false;
   report("Compare con su borrador. Puede copiarlo antes de abrir la versión confirmada.");
  });
 }
 async function discardReviewed(){
  if(!reviewed||comparison.hidden||!doc.defaultView?.confirm("¿Abrir la versión confirmada y retirar el borrador de esta pestaña?"))return;
  const expected=reviewed,id=expected.page.id;
  await run(async()=>{const latest=await session.readPage(id);if(!live())return;if(!equal(latest,expected)){reviewed=latest;comparison.replaceChildren(E("h3",{text:"La versión confirmada cambió"}),createBlockPreview(modelFor(latest),doc));report("Revise la versión más reciente antes de retirar el borrador.");return;}install(latest);uncertain=false;renderTree();report("Versión confirmada abierta.");});
 }
 function destroy(){
  if(life.disposed)return;session?.close();session=null;
  try{clearEditor();life.dispose();}finally{reviewed=null;tree=null;title.input.value="";recovery.value="";element.replaceChildren();element.remove();}
 }
 life.listen(context.signal,"abort",destroy);life.listen(ownerSignal,"abort",destroy);
 renderTree();void initialize();
 return {element,canSuspend,destroy};
}
