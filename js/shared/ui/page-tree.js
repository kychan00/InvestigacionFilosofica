import { createElement as el } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";
import { createButton } from "./button.js";

// Nested semantic lists with explicit buttons; no custom ARIA tree keyboard model.
export function createPageTreeView({roots,children,selectedId=null,onSelect,expanded=new Set(),iconFor=()=>null},doc=globalThis.document){
  if(typeof children!=="function"||typeof onSelect!=="function")throw new TypeError("Tree callbacks required");
  const scope=createScopeLifecycle(), seen=new Set();
  function branch(items,depth){
    const list=el("ul",{className:"if-ui-page-tree"},doc);
    if(depth>8)return list;
    for(const p of items){
      if(seen.has(p.id))continue;seen.add(p.id);
      const li=el("li",{},doc),row=el("div",{className:"if-ui-tree-row"},doc);
      const descendants=children(p.id);
      const open=createButton({label:p.title,icon:iconFor(p),onPress:()=>onSelect(p.id),variant:"ghost"},doc);
      scope.addCleanup(()=>open.destroy());
      if(selectedId===p.id)open.element.setAttribute("aria-current","page");
      if(descendants.length){
        const nested=branch(descendants,depth+1);
        nested.hidden=!expanded.has(p.id);
        const toggle=createButton({label:"Expandir "+p.title,icon:"▸",iconOnly:true,onPress:()=>{
          nested.hidden=!nested.hidden;
          if(nested.hidden)expanded.delete(p.id);else expanded.add(p.id);
          refresh();
        }},doc);
        function refresh(){
          toggle.update({label:(nested.hidden?"Expandir ":"Colapsar ")+p.title,icon:nested.hidden?"▸":"▾"});
          toggle.element.setAttribute("aria-expanded",String(!nested.hidden));
        }
        refresh();scope.addCleanup(()=>toggle.destroy());row.appendChild(toggle.element);
        row.appendChild(open.element);li.append(row,nested);
      }else{row.appendChild(open.element);li.appendChild(row);}
      list.appendChild(li);
    }
    return list;
  }
  const element=branch(roots,1);
  return {element,destroy(){if(scope.disposed)return;try{scope.dispose();}finally{element.remove();}}};
}
