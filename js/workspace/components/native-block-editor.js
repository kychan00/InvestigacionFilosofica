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
export function createNativeBlockEditor({model,allocateId,references,onOpenReference},doc=globalThis.document){
  const life=createScopeLifecycle(), rowsLife=createScopeLifecycle();
  life.addCleanup(()=>rowsLife.dispose());
  const E=(tag,options)=>el(tag,options,doc);
  const session=createNativeEditorSession(model);
  const element=E("section",{className:"if-ws-native-editor",attrs:{"aria-label":"Editor local de página"}});
  if(model.readOnly){element.append(createBlockPreview(model,doc));return {element,canSuspend:()=>true,destroy(){life.dispose();element.remove();}};}
  const feedback=E("p",{className:"if-ws-kicker",attrs:{role:"status","aria-live":"polite"}});
  const toolbar=E("div",{className:"if-ws-editor-tools"});
  const body=E("div",{className:"if-ws-editor-body"});
  const trash=E("div",{className:"if-ws-editor-tools"});
  const controls=new Map(),checks=new Map(),previews=new Map(),hints=new Map(),options=new Map(),referenceButtons=new Map();
  let composing=null,selected=null,expandedActions=null,selection=null;
  const own=(label,onPress,scope=life,variant="ghost")=>{const b=createButton({label,onPress,variant},doc);scope.addCleanup(()=>b.destroy());return b;};
  const select=E("select",{className:"if-ui-input",attrs:{"aria-label":"Tipo de bloque"},children:types.map(([value,label])=>E("option",{text:label,attrs:{value}}))});
  const insertion=own("Insertar bloque",()=>insert(select.value),life,"primary");
  const undo=own("Deshacer cambio",()=>history("undo"));
  const redo=own("Rehacer cambio",()=>history("redo"));
  const slash=own("Convertir / en bloque",()=>{if(selected)change(()=>model.convertSlash(selected,select.value),selected);},life);
  slash.element.classList.add("if-ws-slash-command");
  const formats=E("div",{className:"if-ws-editor-tools if-ws-format-tools",attrs:{"aria-label":"Formato de selección"}});
  const marks=[["bold","Negrita"],["italic","Cursiva"],["underline","Subrayado"],["strike","Tachado"],["code","Código"],["subscript","Subíndice"],["superscript","Superíndice"]];
  const markButtons=marks.map(([type,label])=>own(label,()=>format({type}),life));
  const linkField=createField({id:"if-ws-format-link",label:"URL HTTP/HTTPS",placeholder:"https://…"},doc);
  life.addCleanup(()=>linkField.destroy());
  const link=own("Aplicar o quitar enlace",()=>format({type:"link",href:linkField.input.value.trim()}),life);
  formats.append(...markButtons.map(b=>b.element),linkField.element,link.element);
  toolbar.append(select,insertion.element,slash.element,undo.element,redo.element);
  let picker=null,referenceTrigger=null,referenceAnchor=null;
  if(references){
    referenceTrigger=own("Vincular referencia",()=>{
      if(composing||session.pending){status("Termine la edición antes de vincular una referencia.");return;}
      referenceAnchor=selected;picker.open();referenceTrigger.element.setAttribute("aria-expanded","true");
    },life);
    referenceTrigger.element.setAttribute("aria-expanded","false");
    picker=createReferencePicker({catalog:references,onInsert:(type,key)=>{
      try{
        const entry=references.select(type,key),id=allocateId(),active=model.active(),i=active.findIndex(b=>b.id===referenceAnchor);
        return change(()=>model.insert({id,type,payload:entry.payload,beforeId:i<0?null:active[i+1]?.id??null}),id);
      }catch(error){status(error.message);return false;}
    },onClose:restore=>{referenceTrigger.element.setAttribute("aria-expanded","false");if(restore)referenceTrigger.element.focus();}},doc);
    picker.element.id="if-ws-reference-picker";referenceTrigger.element.setAttribute("aria-controls",picker.element.id);
    life.addCleanup(()=>picker.destroy());toolbar.append(referenceTrigger.element);
  }
  element.append(E("p",{className:"if-ws-kicker",text:"Escritura local · formato mediante selección y vista previa · no se guarda al recargar. Alt+/ abre el selector; / solo permite convertir el párrafo."}),toolbar,...(picker?[picker.element]:[]),formats,feedback,body,trash);
  function status(message="Contenido en memoria."){
    feedback.textContent=message+(session.pending?" · Hay texto pendiente de aplicar.":"");
    undo.update({disabled:!session.canUndo||!!composing});redo.update({disabled:!session.canRedo||!!composing});
    const b=model.get(selected);
    if(referenceTrigger)referenceTrigger.update({disabled:!!composing||!!session.pending});
    slash.element.hidden=!(b?.type==="paragraph"&&!b.payload.semanticRole&&!hasMarks(b.payload.content)&&session.value(selected)==="/"&&!session.pending&&!composing);
    const usable=!!selection&&selection.start<selection.end&&selection.id===selected&&!!b?.payload.content&&!session.pending&&!composing;
    formats.hidden=!usable;
    for(const button of [...markButtons,link])button.update({disabled:!usable});
  }
  function capture(id,input){
    selected=id;selection={id,start:input.selectionStart,end:input.selectionEnd,revision:model.get(id).revision};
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
  function focus(id,offset){const input=controls.get(id);if(!input){if(id){selected=id;referenceButtons.get(id)?.focus({preventScroll:true});}return;}input.focus({preventScroll:true});if(offset!==undefined)input.setSelectionRange(offset,offset);capture(id,input);}
  function change(fn,id,offset){
    if(composing){status("Termine la composición de texto antes de continuar.");return false;}
    try{const result=session.structural(fn);expandedActions=null;render();focus(typeof id==="function"?id(result):id,offset);status("Cambio registrado en el historial local.");return true;}
    catch(error){status(error.message);return false;}
  }
  function insert(type,after=selected){
    const id=allocateId(),active=model.active(),i=active.findIndex(b=>b.id===after);
    change(()=>model.insert({id,type,beforeId:i<0?null:active[i+1]?.id??null}),id);
  }
  function history(direction){
    if(composing)return;
    try{
      const result=session[direction]();if(!result)return;
      const id=model.get(selected)?.status==="active"?selected:result.ids.find(id=>model.get(id)?.status==="active");
      const old=controls.get(id),offset=old?.selectionStart;
      if(result.structural){expandedActions=null;render();}
      else for(const changedId of result.ids){
        const input=controls.get(changedId),check=checks.get(changedId),option=options.get(changedId);
        if(input){input.value=session.value(changedId);refreshPreview(changedId);}
        if(check)check.checked=model.get(changedId).payload.checked;
        if(option)option.element.value=String(model.get(changedId).payload[option.field]);
      }
      focus(id,offset);status(direction==="undo"?"Cambio deshecho.":"Cambio rehecho.");
    }
    catch(error){status(error.message);}
  }
  function apply(id,input){
    try{session.stage(id,input.value,hints.get(id));if(!composing){session.commit(id);hints.delete(id);refreshPreview(id);}capture(id,input);}
    catch(error){status(error.message+" El borrador se conserva.");}
  }
  function split(b,input){
    if(input.selectionStart!==input.selectionEnd){status("Coloque el cursor sin seleccionar texto para dividir.");return;}
    const offset=input.selectionStart,id=allocateId();
    change(()=>model.splitParagraph(b.id,id,offset),id,0);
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
      const action=(label,fn,disabled=false)=>{const button=own(label,fn,rowsLife);button.update({disabled});actions.append(button.element);};
      action("Subir bloque "+(i+1),()=>change(()=>model.move(b.id,blocks[i-1].id),b.id),i===0);
      action("Bajar bloque "+(i+1),()=>change(()=>model.move(b.id,blocks[i+2]?.id??null),b.id),i===blocks.length-1);
      action("Duplicar bloque "+(i+1),()=>{const id=allocateId();change(()=>model.duplicate(b.id,id),id);});
      action("Archivar bloque "+(i+1),()=>change(()=>model.trash(b.id),blocks[i+1]?.id??blocks[i-1]?.id));
      if(b.type==="paragraph"&&input){
        action("Dividir párrafo "+(i+1),()=>split(b,input));
        action("Unir con siguiente "+(i+1),()=>change(()=>model.joinParagraphs(b.id,blocks[i+1].id),b.id),blocks[i+1]?.type!=="paragraph"||editableText(blocks[i+1])===null||blocks[i+1]?.payload.semanticRole!==b.payload.semanticRole);
      }
      row.append(actions);body.append(row);
    });
    const archived=model.snapshot().filter(b=>b.status==="trashed");
    if(archived.length)trash.append(E("span",{text:"Bloques archivados:"}));
    for(const b of archived){const button=own("Restaurar "+(names[b.type]||"referencia")+" · "+b.id,()=>change(()=>model.restore(b.id),b.id),rowsLife);trash.append(button.element);}
    status();
  }
  render();
  return {element,canSuspend(){if(!composing)return true;status("Termine la composición de texto antes de cambiar de página.");return false;},
    destroy(){if(life.disposed)return;try{if(composing&&controls.has(composing))session.stage(composing,controls.get(composing).value,hints.get(composing));life.dispose();}finally{element.remove();}}};
}
