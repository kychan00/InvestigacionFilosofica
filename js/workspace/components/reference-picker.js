import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {createSearchField} from "../../shared/ui/field.js";
const kinds=[["pageRef","Página"],["workRef","Obra"],["noteRef","Nota"],["citationRef","Cita"]];
export function createReferencePicker({catalog,onInsert,onClose},doc=globalThis.document){
  const life=createScopeLifecycle();
  const E=(tag,props)=>el(tag,props,doc);
  const element=E("section",{className:"if-ws-reference-picker",attrs:{"aria-label":"Vincular referencia",hidden:true}});
  const kind=E("select",{className:"if-ui-input",attrs:{"aria-label":"Clase de referencia"},children:kinds.map(([value,text])=>E("option",{text,attrs:{value}}))});
  const target=E("select",{className:"if-ui-input",attrs:{"aria-label":"Referencia disponible"}});
  const detail=E("p",{className:"if-ws-reference-detail"});
  const search=createSearchField({id:"if-ws-ref-search",label:"Buscar referencia",onChange:refresh},doc);
  life.addCleanup(()=>search.destroy());
  const insert=createButton({label:"Vincular referencia seleccionada",variant:"primary",onPress:()=>{if(target.value&&onInsert(kind.value,target.value)!==false)close();}},doc);
  const cancel=createButton({label:"Cancelar referencia",variant:"ghost",onPress:()=>close(true)},doc);
  for(const b of [insert,cancel])life.addCleanup(()=>b.destroy());
  function describe(){
    const entry=filtered.find(item=>item.id===target.value);
    insert.update({disabled:!entry});
    if(!entry){detail.textContent="No hay referencias disponibles para esta búsqueda y ámbito.";return;}
    const p=entry.payload;
    detail.textContent=entry.type==="citationRef"?[entry.detail,p.literal,p.edition.title,p.locator.kind+": "+p.locator.value].join("\n"):entry.detail;
  }
  let filtered=[];
  function refresh(){
    const previous=target.value,q=search.input.value.trim().toLocaleLowerCase("es");
    filtered=catalog.entries(kind.value).filter(e=>[e.title,e.detail,e.payload.literal??""].some(v=>v.toLocaleLowerCase("es").includes(q)));
    target.replaceChildren(E("option",{text:"Seleccione una referencia",attrs:{value:""}}),...filtered.map(e=>E("option",{text:e.title+" · "+e.detail,attrs:{value:e.id}})));
    target.value=filtered.some(e=>e.id===previous)?previous:"";describe();
  }
  life.listen(kind,"change",refresh);life.listen(target,"change",describe);
  life.listen(element,"keydown",event=>{if(event.key==="Escape"&&!event.isComposing){event.preventDefault();event.stopPropagation();close(true);}});
  element.append(E("p",{className:"if-ws-kicker",text:"Páginas locales y registros académicos ficticios. No son fuentes verificadas."}),kind,search.element,target,detail,E("div",{className:"if-ws-editor-tools",children:[insert.element,cancel.element]}));
  function open(){element.hidden=false;search.update({value:""});kind.value="pageRef";refresh();kind.focus();}
  function close(restore=false){element.hidden=true;onClose?.(restore);}
  return {element,open,close,destroy(){life.dispose();element.remove();}};
}
