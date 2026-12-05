import {createElement as el} from "../../../js/shared/dom/elements.js";
export function createRichTodoNodeView({node,execute,canEdit},doc){
  const dom=el("div",{className:"if-ws-rich-todo"},doc),control=el("input",{attrs:{type:"checkbox",checked:node.attrs.checked,"aria-label":"Completar tarea"}},doc),contentDOM=el("div",{className:"if-ws-rich-todo-text"},doc);
  control.contentEditable="false";dom.append(control,contentDOM);
  let current=node;
  function change(){if(!canEdit()||!execute())control.checked=current.attrs.checked;}
  control.addEventListener("change",change);
  return {dom,contentDOM,stopEvent:event=>event.target===control,ignoreMutation:m=>m.target===control,
    update(next){if(next.type!==current.type||next.attrs.blockId!==current.attrs.blockId)return false;current=next;control.checked=next.attrs.checked;return true;},
    destroy(){control.removeEventListener("change",change);}};
}
