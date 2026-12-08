import {createElement as el,safeHttpUrl} from "../../../js/shared/dom/elements.js";
import {createScopeLifecycle} from "../../../js/shared/lifecycle/scope.js";
import {createButton} from "../../../js/shared/ui/button.js";
import {createField} from "../../../js/shared/ui/field.js";
import {createReferencePicker} from "../../../js/workspace/components/reference-picker.js";
import {createUnifiedReferencePicker} from "../../../js/workspace/components/unified-reference-picker.js";
import {notebookCitationDetails} from "../../../js/workspace/application/notebook-citation-details.js";
import {richBlockContext} from "../../../js/workspace/application/rich-editor-actions.js";
import {mountEditable} from "./tiptap.mjs";
const types=[["paragraph","Párrafo"],["heading","Encabezado"],["list","Lista"],["quoteText","Cita informal"],["todo","Tarea"],["divider","Separador"]];
const marks=[["bold","Negrita","B"],["italic","Cursiva","I"],["underline","Subrayado","U"],["strike","Tachado","S"],["code","Código","<>"],["subscript","Subíndice","x₂"],["superscript","Superíndice","x²"]];
export function createTiptapEditorUI({model,allocateId,references,onOpenReference,onConsultBlock=null,contentOnly=false,onStructure=null,notebookCitation=null,unifiedCatalog=null,onEditorStatus=()=>{},onCandidate=null,persistentProfile=false,allowedStructure=null},doc=globalThis.document){
  const E=(tag,props)=>el(tag,props,doc),life=createScopeLifecycle();
  const element=E("section",{className:"if-ws-rich-editor",attrs:{"aria-label":persistentProfile?"Editor enriquecido":"Editor enriquecido experimental"}});
  const toolbar=E("div",{className:"if-ws-editor-tools if-ws-rich-toolbar",attrs:{"aria-label":"Formato y edición"}});
  const actions=E("div",{className:"if-ws-editor-tools",attrs:{hidden:true,"aria-label":"Acciones del bloque activo"}});
  const recovery=E("section",{className:"if-ws-editor-recovery",attrs:{hidden:true,"aria-label":"Recuperar borrador enriquecido"}});
  const feedback=E("p",{className:"if-ws-kicker",attrs:{role:"status","aria-live":"polite"}});
  const host=E("div",{className:"if-ws-rich-document"});
  let mounted=null,actionAnchor=null,pointerActionTarget=null,confirmation=false,referenceAnchor=null,structureBlocked=false;
  const own=c=>{life.addCleanup(()=>c.destroy());return c;};
  const button=(label,onPress,extra={})=>own(createButton({label,onPress,variant:"ghost",...extra},doc));
  function context(){
    const s=mounted?.selection();
    return richBlockContext(model,{anchorId:s?.anchor?.id,headId:s?.head?.id});
  }
  // A menu is a deliberate choice of block, not a moving cursor target.
  // Toolbar focus/blur and WebKit selection updates must not change it.
  function actionContext(){
    return richBlockContext(model,{anchorId:actionAnchor,headId:actionAnchor});
  }
  function closeActions(){actionAnchor=null;}
  function preservePointerSelection(control){
    life.listen(control.element,"mousedown",event=>{
      if(event.button===0)event.preventDefault();
    });
    return control;
  }
  function report(message){if(feedback.textContent!==message)feedback.textContent=message;refresh();}
  function run(intent){if(!mounted||mounted.blocked)return false;const ok=mounted.execute(intent);if(ok&&["insert","duplicate","restore","convertSlash","reference","listEdit"].includes(intent.kind))mounted.editor.view.focus();refresh();return ok;}
  function mark(type,attrs){
    if(!mounted||mounted.blocked)return;
    try{
      const {editor}=mounted;
      if(editor.state.selection.empty){report("Seleccione un fragmento para aplicar formato.");return;}
      editor.chain().focus().toggleMark(type,attrs).run();refresh();
    }catch(error){report(error.message);}
  }
  const markButtons=marks.map(([type,label,icon])=>({type,b:button(label,()=>mark(type),{icon,iconOnly:true})}));
  const linkField=own(createField({id:"if-ws-rich-link",label:"URL HTTP/HTTPS",placeholder:"https://…"},doc));
  const link=button("Aplicar enlace",()=>{
    try{const value=linkField.input.value.trim();if(!/^https?:\/\//i.test(value))throw new Error("Use una URL HTTP o HTTPS completa.");mark("link",{href:safeHttpUrl(value)});}
    catch(error){report(error.message);}
  });
  const unlink=button("Quitar enlace",()=>{if(mounted&&!mounted.blocked&&!mounted.editor.state.selection.empty)mounted.editor.chain().focus().unsetMark("link").run();});
  const linkPanel=E("div",{className:"if-ws-editor-tools",attrs:{hidden:true},children:[linkField.element,link.element,unlink.element]});
  const linkToggle=button("Enlace",()=>{linkPanel.hidden=!linkPanel.hidden;linkToggle.element.setAttribute("aria-expanded",String(!linkPanel.hidden));if(!linkPanel.hidden)linkField.input.focus();},{icon:"↗",iconOnly:true});
  linkToggle.element.setAttribute("aria-expanded","false");
  const undo=button("Deshacer cambio",()=>run({kind:"undo"}),{icon:"↶",iconOnly:true});
  const redo=button("Rehacer cambio",()=>run({kind:"redo"}),{icon:"↷",iconOnly:true});
  const select=E("select",{className:"if-ui-input",attrs:{"aria-label":"Tipo de bloque"},children:types.map(([value,text])=>E("option",{text,attrs:{value}}))});
  const insert=button("Insertar bloque",()=>run({kind:"insert",type:select.value,beforeId:context().beforeId}),{variant:"primary"});
  const convert=button("Convertir / en bloque",()=>run({kind:"convertSlash",id:context().id,type:select.value}));
  const convertSlot=E("div",{attrs:{hidden:true},children:[convert.element]});
  const actionToggle=preservePointerSelection(button("Acciones del bloque",event=>{
    // A pointer can move DOM focus before click (particularly on touch).
    // Resolve the identity captured at pointerdown, not a later caret.
    const captured=event.detail!==0?pointerActionTarget:null;
    pointerActionTarget=null;
    if(actionAnchor!==null){closeActions();refresh();return;}
    const c=captured===null?context():richBlockContext(model,{anchorId:captured.id,headId:captured.id});
    if(c.id&&!structureBlocked&&!mounted?.blocked)actionAnchor=c.id;
    refresh();
  }));
  life.listen(doc,"pointerdown",()=>{
    if(pointerActionTarget!==null){pointerActionTarget=null;refresh();}
  },{capture:true});
  life.listen(actionToggle.element,"pointerdown",event=>{
    if(event.isPrimary&&event.button===0){
      pointerActionTarget={id:context().id,pointerId:event.pointerId};
      refresh();
    }
  });
  life.listen(doc,"pointercancel",event=>{
    if(pointerActionTarget?.pointerId===event.pointerId){pointerActionTarget=null;refresh();}
  },{capture:true});
  life.listen(doc,"pointerup",event=>{
    if(pointerActionTarget?.pointerId===event.pointerId&&!actionToggle.element.contains(event.target)){
      pointerActionTarget=null;refresh();
    }
  },{capture:true});
  life.listen(actionToggle.element,"keydown",()=>{pointerActionTarget=null;refresh();});
  actionToggle.element.setAttribute("aria-expanded","false");
  const actionTarget=E("p",{className:"if-ws-kicker",attrs:{hidden:true,"aria-label":"Bloque de las acciones"}});
  const blockActions=[
    ["Subir",c=>c.canUp,c=>({kind:"move",id:c.id,beforeId:c.upBeforeId})],
    ["Bajar",c=>c.canDown,c=>({kind:"move",id:c.id,beforeId:c.downBeforeId})],
    ["Duplicar",c=>!!c.id,c=>({kind:"duplicate",id:c.id})],
    ["Unir con siguiente",c=>c.canJoin,c=>({kind:"join",id:c.id,followingId:c.followingId,offset:c.joinOffset})],
    ["Archivar",c=>!!c.id,c=>({kind:"archive",id:c.id})]
  ].filter(([label])=>!allowedStructure||label==="Archivar").map(([label,allowed,intent])=>({allowed,b:preservePointerSelection(button(label,()=>{
    const c=actionContext();
    if(!structureBlocked&&c.id&&allowed(c)&&mounted&&!mounted.blocked)run(intent(c));
  }))}));
  actions.append(actionTarget,...blockActions.map(x=>x.b.element));
  const listKind=E("select",{className:"if-ui-input",attrs:{"aria-label":"Tipo de lista"},children:[E("option",{text:"Viñetas",attrs:{value:"bullet"}}),E("option",{text:"Numerada",attrs:{value:"ordered"}})]});
  const headingLevel=E("select",{className:"if-ui-input",attrs:{"aria-label":"Nivel de encabezado"},children:[1,2,3].map(n=>E("option",{text:"Nivel "+n,attrs:{value:String(n)}}))});
  life.listen(listKind,"change",()=>{run({kind:"listKind",id:context().id,value:listKind.value});refresh();});
  life.listen(headingLevel,"change",()=>{run({kind:"headingLevel",id:context().id,value:Number(headingLevel.value)});refresh();});
  const listButtons=[["Dividir elemento","split"],["Aumentar sangría","indent"],["Reducir sangría","outdent"],["Unir con anterior","joinPrevious"]].map(([label,action])=>button(label,()=>{const p=mounted?.listPoint();if(p)run({kind:"listEdit",...p,action});}));
  const listTools=E("div",{className:"if-ws-editor-tools",attrs:{hidden:true},children:[listKind,...listButtons.map(b=>b.element),E("small",{text:"Enter divide · Alt+→ aumenta sangría · Alt+← reduce sangría · Tab cambia de control."})]});
  const headingTools=E("div",{className:"if-ws-editor-tools",attrs:{hidden:true},children:[headingLevel]});
  const archived=E("select",{className:"if-ui-input",attrs:{"aria-label":"Bloque archivado"}});
  const restore=button("Restaurar bloque",()=>{if(archived.value)run({kind:"restore",id:archived.value});});
  const archiveSlot=E("div",{className:"if-ws-editor-tools",attrs:{hidden:true},children:[archived,restore.element]});
  const resume=button("Continuar escritura",()=>{if(mounted&&!mounted.blocked)mounted.editor.view.focus();});
  const plainPaste=E("input",{attrs:{type:"checkbox","aria-label":"Pegar sin formato"}});
  life.listen(plainPaste,"change",()=>mounted?.setPlainPaste(plainPaste.checked));
  toolbar.append(...markButtons.map(x=>x.b.element),linkToggle.element,undo.element,redo.element,resume.element,E("label",{className:"if-ws-rich-paste-option",children:[plainPaste,"Pegar sin formato"]}));
  const insertion=E("div",{className:"if-ws-editor-tools",children:[select,insert.element,convertSlot,actionToggle.element]});
  const structureHint=E("p",{className:"if-ws-kicker",text:"Guarde el contenido para habilitar las acciones de bloques.",attrs:{hidden:true,role:"status"}});
  let picker=null,referenceTrigger=null;
  if(references&&!unifiedCatalog){
    referenceTrigger=button("Vincular referencia",()=>{referenceAnchor=context().id;picker.open();referenceTrigger.element.setAttribute("aria-expanded","true");});
    referenceTrigger.element.setAttribute("aria-expanded","false");
    picker=own(createReferencePicker({catalog:references,onInsert:(type,key)=>{
      const blocks=model.active(),i=blocks.findIndex(b=>b.id===referenceAnchor);
      if(referenceAnchor!==null&&i<0){report("El bloque de inserción ya no está disponible. Vuelva a abrir el selector.");return false;}
      return run({kind:"reference",type,key,beforeId:i>=0?blocks[i+1]?.id??null:null});
    },onClose:focus=>{referenceTrigger.element.setAttribute("aria-expanded","false");if(focus)referenceTrigger.element.focus();}},doc));
    insertion.append(referenceTrigger.element);
  }
  // One entry point for search and historical review in the opt-in laboratory.
  let citationReview=null,citationPanel=null,citationConfirm=null,citationNotice=null,unifiedPicker=null,unifiedTrigger=null,anchor=null;
  const version=()=>JSON.stringify([model.structureRevision,model.active().map(b=>[b.id,b.revision])]);
  if(unifiedCatalog&&unifiedCatalog.pageId===model.pageId&&notebookCitation&&!contentOnly&&!onStructure&&model.acceptsLocalNotebookIdentity?.(unifiedCatalog.identity)){
    const title=E("h3",{text:"Revisar cita académica",attrs:{tabindex:"-1"}});
    const details=E("div",{className:"if-ws-notebook-review-details"});
    citationNotice=E("p",{className:"if-ws-kicker",attrs:{role:"status",hidden:true}});
    function finish(restore){
      const previous=anchor;anchor=null;citationReview=null;citationPanel.hidden=true;details.replaceChildren();
      unifiedPicker.close();unifiedTrigger.element.setAttribute("aria-expanded","false");
      if(restore&&mounted&&!mounted.blocked){
        if(previous?.version!==version()||!mounted.restoreCapturedSelection(previous.selection))unifiedTrigger.element.focus();
      }else if(restore)unifiedTrigger.element.focus();
      refresh();
    }
    function current(){
      return !!anchor&&!mounted.blocked&&!structureBlocked&&anchor.version===version();
    }
    function showReview(review){
      citationReview=review;const p=review.capture;
      details.replaceChildren(E("p",{text:"Captura histórica: el literal y la edición no cambiarán al editar la nota original."}),
        E("p",{className:"if-ws-rich-citation",text:p.literal}),
        ...notebookCitationDetails(p).map(({label,value})=>E("p",{text:label+": "+value})),
        E("p",{text:"Vista previa APA: "+review.preview.reference}),
        ...review.preview.warnings.map(w=>E("p",{className:"if-ws-kicker",text:w})));
      unifiedPicker.close({preserve:true});citationPanel.hidden=false;refresh();title.focus();
    }
    unifiedPicker=own(createUnifiedReferencePicker({catalog:unifiedCatalog,onSelect:key=>{
      if(!current()){report("El documento cambió. Cierre el selector y elija nuevamente el lugar de inserción.");return false;}
      const entry=unifiedCatalog.select(key);
      if(entry.action==="reviewCitation"){showReview(entry.review);return true;}
      const ok=mounted.execute({kind:"unifiedReference",key,beforeId:anchor.beforeId},anchor.selection.points);
      if(ok){finish(false);mounted.editor.view.focus();report("Referencia vinculada; continúe escribiendo.");}
      return ok;
    },onCancel:()=>finish(true)},doc));
    unifiedTrigger=preservePointerSelection(button("Buscar referencias",()=>{
      if(!mounted||mounted.blocked||structureBlocked)return;
      if(anchor){finish(true);return;}
      const c=context(),selection=mounted.captureSelection();
      if(!c.id||!["paragraph","heading","quoteText","todo"].includes(c.type)||!selection){report("Seleccione texto o sitúe el cursor en un bloque de escritura.");return;}
      anchor={beforeId:c.beforeId,version:version(),selection};
      unifiedPicker.open();unifiedTrigger.element.setAttribute("aria-expanded","true");refresh();
    }));
    unifiedTrigger.element.setAttribute("aria-expanded","false");
    citationConfirm=button("Confirmar e insertar cita",()=>{
      if(!citationReview||!current())return;
      try{
        const ok=mounted.execute({kind:"notebookCitation",projection:notebookCitation.read(),review:citationReview,confirmed:true,beforeId:anchor.beforeId},anchor.selection.points);
        if(ok){finish(false);mounted.editor.view.focus();report("Cita histórica incorporada; continúe escribiendo.");}
        else refresh();
      }catch(error){report(error.message);}
    },{variant:"primary"});
    const cancel=button("Cancelar revisión de cita",()=>finish(true));
    const back=button("Volver a referencias",()=>{citationReview=null;citationPanel.hidden=true;details.replaceChildren();unifiedPicker.open({reset:false});refresh();});
    citationPanel=E("section",{className:"if-ws-notebook-review",attrs:{hidden:true,"aria-label":"Revisión de cita académica"},children:[title,details,citationNotice,E("div",{className:"if-ws-editor-tools",children:[citationConfirm.element,back.element,cancel.element]})]});
    life.listen(citationPanel,"keydown",event=>{if(event.key==="Escape"&&!event.isComposing){event.preventDefault();event.stopPropagation();finish(true);}});
    insertion.append(unifiedTrigger.element);
  }
  const rejected=E("textarea",{className:"if-ui-input",attrs:{readonly:true,rows:6,"aria-label":"JSON del borrador rechazado"}});
  const copyDraft=button("Seleccionar borrador para copiar",()=>{rejected.focus();rejected.select();report("Borrador seleccionado. Use Copiar del dispositivo.");});
  const discard=button("Descartar borrador rechazado",()=>{
    if(!confirmation){confirmation=true;report("Confirme el descarte. Copie antes cualquier contenido que desee conservar.");return;}
    if(mounted.discardRejected()){confirmation=false;refresh();}
  },{variant:"danger"});
  const resync=button("Volver a sincronizar vista",()=>{mounted?.resync();refresh();});
  const finishComposition=button("Finalizar composición",()=>mounted?.finishComposition());
  const compositionSlot=E("div",{attrs:{hidden:true},children:[finishComposition.element]});
  recovery.append(E("p",{text:"Edición rechazada. Se conserva el primer candidato JSON; copie lo necesario antes de descartarlo."}),rejected,copyDraft.element,discard.element);
  const syncSlot=E("div",{attrs:{hidden:true},children:[resync.element]});
  element.append(E("p",{className:"if-ws-kicker",text:persistentProfile?"Escriba y guarde sus cambios en la investigación.":contentOnly?"Laboratorio Tiptap · contenido ficticio · guardado en emulador":"Laboratorio Tiptap · datos ficticios · cambios solo en memoria"}),toolbar,linkPanel,insertion,structureHint,...(picker?[picker.element]:[]),...(unifiedPicker?[unifiedPicker.element]:[]),...(citationPanel?[citationPanel]:[]),actions,listTools,headingTools,archiveSlot,feedback,recovery,syncSlot,compositionSlot,host);
  function refresh(){
    if(!mounted)return;
    const blocked=mounted.blocked,structuralBlocked=blocked||structureBlocked,c=context(),s=mounted.editor.state.selection;
    structureHint.hidden=!onStructure||!structureBlocked;
    insertion.hidden=contentOnly&&!onStructure;
    for(const {type,b} of markButtons){b.update({disabled:blocked||s.empty});b.element.setAttribute("aria-pressed",String(mounted.editor.isActive(type)));}
    for(const b of [link,unlink,linkToggle])b.update({disabled:blocked||s.empty});
    resume.update({disabled:blocked});select.disabled=structuralBlocked;insert.update({disabled:structuralBlocked});convert.update({disabled:structuralBlocked});convertSlot.hidden=!c.canConvertSlash||blocked||!!allowedStructure&&!allowedStructure.includes("convertSlash");
    undo.update({disabled:blocked||!model.localHistory.canUndo});redo.update({disabled:blocked||!model.localHistory.canRedo});
    const target=actionContext();
    if(actionAnchor!==null&&!target.id)closeActions();
    const menuOpen=actionAnchor!==null&&!!target.id&&!structuralBlocked;
    const captured=pointerActionTarget&&richBlockContext(model,{anchorId:pointerActionTarget.id,headId:pointerActionTarget.id});
    actionToggle.update({disabled:structuralBlocked||(!c.id&&!menuOpen&&!captured?.id)});
    const expandedValue=String(menuOpen);
    if(actionToggle.element.getAttribute("aria-expanded")!==expandedValue)actionToggle.element.setAttribute("aria-expanded",expandedValue);
    if(actions.hidden===menuOpen)actions.hidden=!menuOpen;
    if(actionTarget.hidden===menuOpen)actionTarget.hidden=!menuOpen;
    if(menuOpen){
      const activeBlocks=model.active(),index=activeBlocks.findIndex(b=>b.id===target.id);
      const description="Bloque "+(index+1)+" de "+activeBlocks.length+" · "+(types.find(([type])=>type===target.type)?.[1]??"Referencia");
      if(actionTarget.textContent!==description)actionTarget.textContent=description;
    }
    for(const {allowed,b} of blockActions)b.update({disabled:structuralBlocked||!menuOpen||!allowed(target)});
    const block=model.get(c.id),point=mounted.listPoint();
    listTools.hidden=blocked||c.type!=="list";headingTools.hidden=blocked||c.type!=="heading";
    if(c.type==="list")listKind.value=block.payload.kind;
    if(c.type==="heading")headingLevel.value=String(block.payload.level);
    for(const b of listButtons)b.update({disabled:blocked||!point});
    if(referenceTrigger)referenceTrigger.update({disabled:blocked});
    if(unifiedTrigger)unifiedTrigger.update({disabled:structuralBlocked});
    const stale=structuralBlocked||!anchor||anchor.version!==version();
    const reason=structuralBlocked?"Resuelva la edición pendiente antes de insertar.":anchor&&stale?"El documento cambió. Cierre y vuelva a elegir el lugar de inserción.":"";
    unifiedPicker?.setBlocked(stale,reason);
    if(citationConfirm)citationConfirm.update({disabled:stale||!citationReview});
    if(citationNotice){citationNotice.hidden=!reason;citationNotice.textContent=reason;}
    const pending=mounted.controller.rejected;
    recovery.hidden=!pending;
    if(pending){const json=JSON.stringify(pending.json,null,2);if(rejected.value!==json)rejected.value=json;}
    else {rejected.value="";confirmation=false;}
    discard.update({label:confirmation?"Confirmar descarte del borrador":"Descartar borrador rechazado",disabled:mounted.controller.composing});
    syncSlot.hidden=!blocked||mounted.controller.pending||mounted.controller.composing;
    compositionSlot.hidden=!mounted.compositionCanFinish;
    const items=model.snapshot().filter(b=>b.status==="trashed"),previous=archived.value;
    if(items.map(b=>b.id).join("|")!==Array.from(archived.options,o=>o.value).join("|")){
      archived.replaceChildren(...items.map(b=>E("option",{text:b.type+" · "+b.id,attrs:{value:b.id}})));
      if(items.some(b=>b.id===previous))archived.value=previous;
    }
    archiveSlot.hidden=(contentOnly&&!onStructure)||!items.length;restore.update({disabled:structuralBlocked||!items.length});
  }
  return {element,mount(){
    if(mounted||life.disposed||!element.isConnected)return false;
    mounted=mountEditable(host,{model,allocateId,references,onOpenReference,onConsultBlock,unifiedCatalog,contentOnly,onStructure:allowedStructure&&onStructure?intent=>{if(allowedStructure.includes(intent.kind))onStructure(intent);else report("Operación no disponible en el plan gratuito.");}:onStructure,onCandidate,onStatus:state=>{report(state.message);onEditorStatus(state);}});
    life.addCleanup(()=>mounted.destroy());
    mounted.editor.on("selectionUpdate",refresh);mounted.editor.on("transaction",refresh);
    life.addCleanup(()=>{mounted.editor.off("selectionUpdate",refresh);mounted.editor.off("transaction",refresh);});
    // Only intentional editing gestures close the anchored menu.
    // Do not close on blur/selectionUpdate from a toolbar interaction.
    life.listen(host,"pointerdown",()=>{if(actionAnchor!==null){closeActions();refresh();}});
    life.listen(host,"keydown",event=>{
      if(actionAnchor!==null){closeActions();refresh();}

      if(event.key==="/"&&event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.isComposing&&!mounted.blocked){event.preventDefault();select.focus();}
    });
    refresh();return true;
  },setStructureBlocked(value){if(structureBlocked!==!!value){structureBlocked=!!value;if(structureBlocked){closeActions();pointerActionTarget=null;}refresh();}},captureConsultationSelection(){return mounted&&!mounted.blocked?mounted.captureSelection():null;},restoreConsultationSelection(saved){
    // Do not replace a caret deliberately moved while a non-modal consultation was open.
    if(!mounted||!saved||JSON.stringify(mounted.editor.state.selection.toJSON())!==JSON.stringify(saved.json))return false;
    return mounted.restoreCapturedSelection(saved);
  },focusBlock(id,offset){return mounted?.focusBlock(id,offset)===true;},resync(){return mounted?.resync()===true;},isReady(){return !!mounted&&mounted.canSuspend();},canSuspend(){if(!mounted||mounted.canSuspend())return true;report("Resuelva el borrador, la composición o la sincronización antes de salir.");return false;},destroy(){if(life.disposed)return;try{life.dispose();}finally{element.remove();}}};
}
