import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createReferencePicker} from "./reference-picker.js";
import {isReferenceType} from "../application/local-reference-catalog.js";
import {createField} from "../../shared/ui/field.js";
import {hasMarks} from "../domain/text-ranges.js";
import {createButton} from "../../shared/ui/button.js";
import {createBlockPreview} from "./block-preview.js";
import {createNativeEditorSession,editableText} from "../application/native-editor-session.js";
const types=[["paragraph","Párrafo"],["heading","Encabezado"],["list","Lista"],["quoteText","Cita informal"],["todo","Tarea"],["divider","Separador"]];
const names={...Object.fromEntries(types),pageRef:"Página vinculada",workRef:"Obra vinculada",noteRef:"Nota vinculada",citationRef:"Captura de cita"};
export function createNativeBlockEditor({model,allocateId,references,onOpenReference,onStructure=null,allowedStructure=null,onEditorStatus=()=>{}},doc=globalThis.document){
  const life=createScopeLifecycle(), rowsLife=createScopeLifecycle();
  life.addCleanup(()=>rowsLife.dispose());
  const E=(tag,options)=>el(tag,options,doc);
  const session=createNativeEditorSession(model);
  const element=E("section",{className:"if-ws-native-editor",attrs:{"aria-label":onStructure?"Editor de página":"Editor local de página"}});
  if(model.readOnly){element.append(createBlockPreview(model,doc));return {element,canSuspend:()=>true,destroy(){life.dispose();element.remove();}};}
  const feedback=E("p",{className:"if-ws-kicker",attrs:{role:"status","aria-live":"polite"}});
  const toolbar=E("div",{className:"if-ws-editor-tools"});
  const body=E("div",{className:"if-ws-editor-body"});
  const trash=E("div",{className:"if-ws-editor-tools"});
  const controls=new Map(),checks=new Map(),previews=new Map(),hints=new Map(),options=new Map(),referenceButtons=new Map();
  let composing=null,selected=session.restoreView()?.id??null,expandedActions=null,selection=null,discardCandidate=null;
  const own=(label,onPress,scope=life,variant="ghost")=>{const b=createButton({label,onPress,variant},doc);scope.addCleanup(()=>b.destroy());return b;};
  const select=E("select",{className:"if-ui-input",attrs:{"aria-label":"Tipo de bloque"},children:types.map(([value,label])=>E("option",{text:label,attrs:{value}}))});
  const insertion=own("Insertar bloque",()=>insert(select.value),life,"primary");
  const undo=own("Deshacer cambio",()=>history("undo"));
  const redo=own("Rehacer cambio",()=>history("redo"));
  const slash=own("Convertir / en bloque",()=>{if(selected)structure({kind:"convertSlash",id:selected,type:select.value},()=>model.convertSlash(selected,select.value),selected);},life);
  slash.element.classList.add("if-ws-slash-command");
  const formats=E("div",{className:"if-ws-editor-tools if-ws-format-tools",attrs:{"aria-label":"Formato de selección"}});
  const marks=[["bold","Negrita"],["italic","Cursiva"],["underline","Subrayado"],["strike","Tachado"],["code","Código"],["subscript","Subíndice"],["superscript","Superíndice"]];
  const markButtons=marks.map(([type,label])=>own(label,()=>format({type}),life));
  const linkField=createField({id:"if-ws-format-link",label:"URL HTTP/HTTPS",placeholder:"https://…"},doc);
  life.addCleanup(()=>linkField.destroy());
  const link=own("Aplicar o quitar enlace",()=>format({type:"link",href:linkField.input.value.trim()}),life);
  formats.append(...markButtons.map(b=>b.element),linkField.element,link.element);
  const resume=own("Continuar escritura",()=>{
    const saved=session.restoreView(),input=saved&&controls.get(saved.id);
    if(!input)return;
    input.focus();input.setSelectionRange(saved.start,saved.end,saved.direction);input.scrollTop=saved.scrollTop;capture(saved.id,input);
  },life);
  resume.element.classList.add("if-ws-editor-optional");
  toolbar.append(select,insertion.element,slash.element,undo.element,redo.element,resume.element);
  const recovery=E("section",{className:"if-ws-editor-recovery",attrs:{hidden:true,"aria-label":"Borrador pendiente"}});
  const recoveryMessage=E("p",{text:"El texto no pudo aplicarse. Sigue en memoria; puede corregirlo o seleccionarlo para copiar antes de restaurar el texto anterior."});
  const recoverSelect=E("select",{className:"if-ui-input",attrs:{"aria-label":"Bloque con borrador pendiente"}});
  const copyDraft=own("Seleccionar borrador para copiar",()=>{
    const input=controls.get(recoverSelect.value);
    if(input){input.focus();input.select();status("Borrador seleccionado. Use Copiar del dispositivo.");}
  },life);
  const discard=own("Restaurar texto aplicado",()=>{
    const id=recoverSelect.value,input=controls.get(id);
    if(!input||!session.hasDraft(id)||composing)return;
    if(discardCandidate!==id){discardCandidate=id;status("Confirme la restauración: se descartará este borrador no aplicado.");return;}
    session.clearDraft(id);discardCandidate=null;hints.delete(id);input.value=session.value(id);refreshPreview(id);
    input.focus();capture(id,input);status("Texto aplicado restaurado.");
  },life,"danger");
  life.listen(recoverSelect,"change",()=>{discardCandidate=null;status();});
  recovery.append(recoveryMessage,recoverSelect,E("div",{className:"if-ws-editor-tools",children:[copyDraft.element,discard.element]}));
  let picker=null,referenceTrigger=null,referenceAnchor=null;
  if(references&&!onStructure){
    referenceTrigger=own("Vincular referencia",()=>{
      if(composing||session.pending){status("Termine la edición antes de vincular una referencia.");return;}
      referenceAnchor=selected;picker.open();referenceTrigger.element.setAttribute("aria-expanded","true");
    },life);
    referenceTrigger.element.setAttribute("aria-expanded","false");
    picker=createReferencePicker({catalog:references,onInsert:(type,key)=>{
      try{
        const entry=references.select(type,key),id=allocateId(),active=model.active(),i=active.findIndex(b=>b.id===referenceAnchor);
        if(referenceAnchor!==null&&i<0)throw new Error("El bloque de inserción ya no está disponible. Vuelva a abrir el selector.");
        return change(()=>model.insert({id,type,payload:entry.payload,beforeId:i<0?null:active[i+1]?.id??null}),id);
      }catch(error){status(error.message);return false;}
    },onClose:restore=>{referenceTrigger.element.setAttribute("aria-expanded","false");if(restore)referenceTrigger.element.focus();}},doc);
    picker.element.id="if-ws-reference-picker";referenceTrigger.element.setAttribute("aria-controls",picker.element.id);
    life.addCleanup(()=>picker.destroy());toolbar.append(referenceTrigger.element);
  }
  element.append(E("p",{className:"if-ws-kicker",text:onStructure?"Edite el texto y guarde los cambios. Las operaciones de estructura requieren una confirmación del servicio.":"Escritura local · formato mediante selección y vista previa · no se guarda al recargar. Alt+/ abre el selector; / solo permite convertir el párrafo."}),toolbar,...(picker?[picker.element]:[]),formats,feedback,recovery,body,trash);
  function status(message="Contenido en memoria."){
    feedback.textContent=message+(session.pending?" · Hay texto pendiente de aplicar.":"");
    undo.update({disabled:!session.canUndo||!!composing});redo.update({disabled:!session.canRedo||!!composing});
    const b=model.get(selected);
    resume.element.hidden=!session.restoreView()||!!composing;
    const pending=session.pendingIds();
    recovery.hidden=!pending.length||!!composing;
    const oldChoice=recoverSelect.value;
    if(pending.join("|")!==Array.from(recoverSelect.options,o=>o.value).join("|")){
      recoverSelect.replaceChildren(...pending.map(id=>E("option",{text:"Bloque "+(model.active().findIndex(b=>b.id===id)+1),attrs:{value:id}})));
      if(pending.includes(oldChoice))recoverSelect.value=oldChoice;
      else if(pending.includes(selected))recoverSelect.value=selected;
    }
    discard.update({label:discardCandidate===recoverSelect.value&&discardCandidate!==null?"Confirmar descarte del borrador":"Restaurar texto aplicado",disabled:!!composing||!pending.length});
    if(referenceTrigger)referenceTrigger.update({disabled:!!composing||!!session.pending});
    slash.element.hidden=!!allowedStructure&&!allowedStructure.includes("convertSlash")||!(b?.type==="paragraph"&&!b.payload.semanticRole&&!hasMarks(b.payload.content)&&session.value(selected)==="/"&&!session.pending&&!composing);
    const usable=!!selection&&selection.start<selection.end&&selection.id===selected&&!!b?.payload.content&&!session.pending&&!composing;
    formats.hidden=!usable;
    for(const button of [...markButtons,link])button.update({disabled:!usable});
    onEditorStatus();
  }
  function capture(id,input){
    selected=id;selection={id,start:input.selectionStart,end:input.selectionEnd,revision:model.get(id).revision};
    session.rememberView(id,{start:selection.start,end:selection.end,direction:input.selectionDirection,scrollTop:input.scrollTop});
    status();
  }
  function refreshPreview(id){
    const slot=previews.get(id),b=model.get(id);
    if(!slot||!b)return;
    slot.hidden=!hasMarks(b.payload.content);
    slot.replaceChildren();
    if(!slot.hidden)slot.append(createBlockPreview({readOnly:false,active:()=>[b]},doc));
  }
  function format(mark){
    if(composing||!selection||session.pending)return;
    const {id,start,end,revision}=selection,input=controls.get(id);
    try{
      if(!input||model.get(id)?.revision!==revision||input.value!==session.value(id))throw new Error("La selección cambió; vuelva a seleccionar el texto.");
      session.format(id,start,end,mark);refreshPreview(id);
      input.focus({preventScroll:true});input.setSelectionRange(start,end);capture(id,input);status("Formato actualizado.");
    }catch(error){status(error.message);}
  }
  function focus(id,offset){const input=controls.get(id);if(!input){if(id){selected=id;selection=null;referenceButtons.get(id)?.focus({preventScroll:true});status();}return;}input.focus({preventScroll:true});if(offset!==undefined)input.setSelectionRange(offset,offset);capture(id,input);}
  function change(fn,id,offset){
    if(composing){status("Termine la composición de texto antes de continuar.");return false;}
    try{const result=session.structural(fn);expandedActions=null;render();focus(typeof id==="function"?id(result):id,offset);status("Cambio registrado en el historial local.");return true;}
    catch(error){status(error.message);return false;}
  }
  function structure(intent,local,id,offset){
    if(!onStructure)return change(local,id,offset);
    if(allowedStructure&&!allowedStructure.includes(intent.kind)){status("Operación no disponible en el plan gratuito.");return false;}
    if(composing||session.pending){status("Resuelva primero el texto pendiente.");return false;}
    onStructure(intent);return true;
  }
  function insert(type,after=selected){
    const id=allocateId(),active=model.active(),i=active.findIndex(b=>b.id===after);
    const beforeId=i<0?null:active[i+1]?.id??null;
    structure({kind:"insert",newId:id,type,beforeId},()=>model.insert({id,type,beforeId}),id);
  }
  function history(direction){
    if(composing)return;
    try{
      const result=session[direction]();if(!result)return;
      const id=model.get(selected)?.status==="active"?selected:result.ids.find(id=>model.get(id)?.status==="active");
      const old=controls.get(id),range=old?{start:old.selectionStart,end:old.selectionEnd,direction:old.selectionDirection}:null;
      if(result.structural||result.ids.some(changedId=>{const b=model.get(changedId);return b?.status==="active"&&(editableText(b)===null||!controls.has(changedId));})){expandedActions=null;render();}
      else for(const changedId of result.ids){
        const input=controls.get(changedId),check=checks.get(changedId),option=options.get(changedId);
        if(input){input.value=session.value(changedId);refreshPreview(changedId);}
        if(check)check.checked=model.get(changedId).payload.checked;
        if(option)option.element.value=String(model.get(changedId).payload[option.field]);
      }
      focus(id);const restored=controls.get(id);if(restored&&range){const n=restored.value.length;restored.setSelectionRange(Math.min(n,range.start),Math.min(n,range.end),range.direction);capture(id,restored);}
      status(direction==="undo"?"Cambio deshecho.":"Cambio rehecho.");
    }
    catch(error){status(error.message);}
  }
  function apply(id,input){
    discardCandidate=null;
    try{session.stage(id,input.value,hints.get(id));if(!composing){session.commit(id);hints.delete(id);refreshPreview(id);}capture(id,input);}
    catch(error){capture(id,input);status(error.message+" El borrador se conserva.");}
  }
  function split(b,input){
    if(input.selectionStart!==input.selectionEnd){status("Coloque el cursor sin seleccionar texto para dividir.");return;}
    const offset=input.selectionStart,id=allocateId();
    structure({kind:"split",id:b.id,newId:id,offset},()=>model.splitParagraph(b.id,id,offset),id,0);
  }
  function render(){
    rowsLife.reset();body.replaceChildren();trash.replaceChildren();controls.clear();checks.clear();previews.clear();hints.clear();options.clear();referenceButtons.clear();selection=null;
    const blocks=model.active();
    if(!blocks.some(b=>b.id===selected))selected=null;
    if(!blocks.length)body.append(E("p",{text:"Página libre, sin contenido inicial. Inserte un párrafo para comenzar."}));
    blocks.forEach((b,i)=>{
      const label=names[b.type]||"Referencia académica";
      const row=E("section",{className:"if-ws-editor-block"});row.dataset.blockId=b.id;
      const title=E("p",{className:"if-ws-kicker",text:label+" · "+(i+1)});
      const head=E("div",{className:"if-ws-editor-block-head",children:[title]});
      row.append(head);
      const value=editableText(b);
      let input=null;
      if(value!==null){
        input=E("textarea",{className:"if-ui-input if-ws-editor-text if-ws-editor-"+b.type,attrs:{"aria-label":label+" "+(i+1),rows:b.type==="heading"?1:3,placeholder:b.type==="list"?"Un elemento por línea":"Escriba aquí…"}});
        input.value=session.value(b.id);controls.set(b.id,input);row.append(input);
        rowsLife.listen(input,"focus",()=>capture(b.id,input));
        rowsLife.listen(input,"select",()=>{if(doc.activeElement===input)capture(b.id,input);});
        rowsLife.listen(input,"keyup",()=>capture(b.id,input));
        rowsLife.listen(input,"pointerup",()=>capture(b.id,input));
        rowsLife.listen(input,"scroll",()=>{if(doc.activeElement===input&&selected===b.id)session.rememberView(b.id,{start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,scrollTop:input.scrollTop});});
        rowsLife.listen(input,"blur",()=>{if(selected===b.id)session.rememberView(b.id,{start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,scrollTop:input.scrollTop});});
        rowsLife.listen(input,"paste",event=>{
          if(composing||event.isComposing)return;
          if(session.hasDraft(b.id))return; // native editing can correct an unapplied draft
          if(!event.clipboardData)return; // native textarea remains plain text
          event.preventDefault();discardCandidate=null;
          try{
            const offset=session.paste(b.id,input.selectionStart,input.selectionEnd,event.clipboardData.getData("text/plain"));
            if(offset===null){status("El portapapeles no contiene texto plano.");return;}
            input.value=session.value(b.id);input.setSelectionRange(offset,offset);refreshPreview(b.id);capture(b.id,input);
          }catch(error){input.value=session.value(b.id);capture(b.id,input);status(error.message+(session.hasDraft(b.id)?" El borrador se conserva.":""));}
        });
        rowsLife.listen(input,"beforeinput",event=>{if(!composing&&!session.hasDraft(b.id))hints.set(b.id,{old:input.value,start:input.selectionStart,end:input.selectionEnd,inputType:event.inputType});});
        rowsLife.listen(input,"compositionstart",()=>{if(!session.hasDraft(b.id))hints.set(b.id,{old:input.value,start:input.selectionStart,end:input.selectionEnd,inputType:"insertCompositionText"});composing=b.id;status("Componiendo texto…");});
        rowsLife.listen(input,"compositionend",()=>{composing=null;apply(b.id,input);});
        rowsLife.listen(input,"input",()=>apply(b.id,input));
        if(Array.isArray(b.payload.content)){const slot=E("div",{className:"if-ws-formatted-preview",attrs:{hidden:true,"aria-label":"Vista previa con formato"}});previews.set(b.id,slot);row.append(slot);refreshPreview(b.id);}
        rowsLife.listen(input,"keydown",event=>{
          if(composing||event.isComposing||event.keyCode===229)return;
          if((event.ctrlKey||event.metaKey)&&!event.altKey&&["z","y"].includes(event.key.toLowerCase())){
            if(session.pending)return; // native undo can correct an invalid local draft
            event.preventDefault();history(event.key.toLowerCase()==="y"||event.shiftKey?"redo":"undo");return;
          }
          if(event.key==="Enter"&&!event.shiftKey&&!event.ctrlKey&&!event.metaKey&&!event.altKey&&b.type==="paragraph"){
            if(input.selectionStart===input.selectionEnd&&!session.pending){event.preventDefault();split(b,input);}
          }
          if(event.key==="/"&&event.altKey&&!event.ctrlKey&&!event.metaKey){event.preventDefault();selected=b.id;select.focus();}
        });
        if(b.type==="todo"){
          const checked=E("input",{attrs:{type:"checkbox",checked:b.payload.checked,"aria-label":"Completar tarea "+(i+1)}});
          rowsLife.listen(checked,"change",()=>{if(!change(()=>model.update(b.id,{...model.get(b.id).payload,checked:checked.checked}),b.id))checked.checked=model.get(b.id).payload.checked;});
          checks.set(b.id,checked);row.append(checked);
        }
        if(b.type==="quoteText")row.append(E("small",{text:b.payload.attribution||"Cita informal · sin verificación de fuente"}));
      }else{
        if(isReferenceType(b.type)&&references){
          const resolved=references.describe(b);
          const card=E("div",{className:"if-ws-reference-card",children:[E("strong",{text:b.type==="citationRef"?b.payload.edition.title:resolved.title}),E("small",{text:resolved.synthetic?"Registro de laboratorio · ficticio":"Página local"})]});
          if(b.type==="citationRef")card.append(createBlockPreview({readOnly:false,active:()=>[b]},doc));
          if(!resolved.available)card.append(E("p",{text:"Origen no disponible. La referencia se conserva."}));
          else if(onOpenReference){
            const open=own(b.type==="pageRef"?"Abrir página vinculada":"Consultar origen "+(i+1),()=>{if(!composing&&!session.pending)onOpenReference(resolved.ref,open.element);else status("Termine la edición antes de abrir el origen.");},rowsLife);
            referenceButtons.set(b.id,open.element);card.append(open.element);
          }
          row.append(card);
        }else row.append(createBlockPreview({readOnly:false,active:()=>[b]},doc));
        if(!["divider","pageRef","workRef","noteRef","citationRef"].includes(b.type))row.append(E("small",{text:"Formato conservado; esta estructura aún no admite edición nativa."}));
      }
      if(input&&["heading","list"].includes(b.type)){
        const values=b.type==="heading"?[["1","Nivel 1"],["2","Nivel 2"],["3","Nivel 3"]]:[["bullet","Viñetas"],["ordered","Numerada"]];
        const field=b.type==="heading"?"level":"kind";
        const option=E("select",{className:"if-ui-input",attrs:{"aria-label":(b.type==="heading"?"Nivel de encabezado ":"Tipo de lista ")+(i+1)},children:values.map(([value,text])=>E("option",{text,attrs:{value}}))});
        option.value=String(b.payload[field]);
        rowsLife.listen(option,"change",()=>{if(!change(()=>model.update(b.id,{...model.get(b.id).payload,[field]:field==="level"?Number(option.value):option.value}),b.id))option.value=String(model.get(b.id).payload[field]);});
        options.set(b.id,{element:option,field});head.append(option);
      }
      const actions=E("div",{className:"if-ws-editor-tools if-ws-editor-block-actions",attrs:{hidden:expandedActions!==b.id}});
      actions.id="if-ws-block-actions-"+b.id;
      const toggle=own("Acciones del bloque "+(i+1),()=>{
        const open=actions.hidden;
        for(const panel of body.querySelectorAll(".if-ws-editor-block-actions"))panel.hidden=true;
        for(const trigger of body.querySelectorAll(".if-ws-editor-action-trigger"))trigger.setAttribute("aria-expanded","false");
        expandedActions=open?b.id:null;actions.hidden=!open;toggle.element.setAttribute("aria-expanded",String(open));
      },rowsLife);
      toggle.element.classList.add("if-ws-editor-action-trigger");
      toggle.element.setAttribute("aria-expanded",String(!actions.hidden));toggle.element.setAttribute("aria-controls",actions.id);head.append(toggle.element);
      const action=(label,fn,disabled=false)=>{if(allowedStructure&&!label.startsWith("Archivar bloque "))return;const button=own(label,fn,rowsLife);button.update({disabled});actions.append(button.element);};
      action("Subir bloque "+(i+1),()=>structure({kind:"move",id:b.id,beforeId:blocks[i-1].id},()=>model.move(b.id,blocks[i-1].id),b.id),i===0);
      action("Bajar bloque "+(i+1),()=>structure({kind:"move",id:b.id,beforeId:blocks[i+2]?.id??null},()=>model.move(b.id,blocks[i+2]?.id??null),b.id),i===blocks.length-1);
      action("Duplicar bloque "+(i+1),()=>{const id=allocateId();structure({kind:"duplicate",id:b.id,newId:id},()=>model.duplicate(b.id,id),id);});
      action("Archivar bloque "+(i+1),()=>structure({kind:"archive",id:b.id},()=>model.trash(b.id),blocks[i+1]?.id??blocks[i-1]?.id));
      if(b.type==="paragraph"&&input){
        action("Dividir párrafo "+(i+1),()=>split(b,input));
        action("Unir con siguiente "+(i+1),()=>structure({kind:"join",id:b.id,followingId:blocks[i+1].id},()=>model.joinParagraphs(b.id,blocks[i+1].id),b.id),blocks[i+1]?.type!=="paragraph"||editableText(blocks[i+1])===null||blocks[i+1]?.payload.semanticRole!==b.payload.semanticRole);
      }
      row.append(actions);body.append(row);
    });
    const archived=model.snapshot().filter(b=>b.status==="trashed");
    if(archived.length)trash.append(E("span",{text:"Bloques archivados:"}));
    for(const b of archived){const button=own("Restaurar "+(names[b.type]||"referencia")+" · "+b.id,()=>structure({kind:"restore",id:b.id},()=>model.restore(b.id),b.id),rowsLife);trash.append(button.element);}
    status();
  }
  render();
  const saved=session.restoreView(),savedInput=saved&&controls.get(saved.id);
  if(savedInput){savedInput.setSelectionRange(saved.start,saved.end,saved.direction);savedInput.scrollTop=saved.scrollTop;selection={id:saved.id,start:saved.start,end:saved.end,revision:saved.revision};status();}
  return {element,isReady:()=>!composing&&!session.pending,canSuspend(){if(!composing)return true;status("Termine la composición de texto antes de cambiar de página.");return false;},
    destroy(){if(life.disposed)return;try{if(composing&&controls.has(composing))session.stage(composing,controls.get(composing).value,hints.get(composing));const input=controls.get(selected);if(input)session.rememberView(selected,{start:input.selectionStart,end:input.selectionEnd,direction:input.selectionDirection,scrollTop:input.scrollTop});life.dispose();}finally{element.remove();}}};
}
