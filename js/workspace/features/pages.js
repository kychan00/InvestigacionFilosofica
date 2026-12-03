import { createElement as el } from "../../shared/dom/elements.js";
import { createScopeLifecycle } from "../../shared/lifecycle/scope.js";
import { createButton } from "../../shared/ui/button.js";
import { createField } from "../../shared/ui/field.js";
import { createPanel } from "../../shared/ui/panel.js";
import { createPageTreeView } from "../../shared/ui/page-tree.js";

// Consumer of a scoped, in-memory model; no Firestore or rich editor.
export function createPagesView({model,state,allocateId},doc=globalThis.document){
  const life=createScopeLifecycle(), renderLife=createScopeLifecycle();
  life.addCleanup(()=>renderLife.dispose());
  const E=(tag,props)=>el(tag,props,doc);
  const element=E("section",{className:"if-ws-pages"});
  const feedback=E("p",{className:"if-ws-page-feedback",attrs:{role:"status","aria-live":"polite"}});
  const body=E("div",{className:"if-ws-page-body"});
  element.append(E("p",{text:"Páginas de prueba · los cambios se pierden al recargar."}),feedback,body);
  const own=c=>{renderLife.addCleanup(()=>c.destroy());return c;};
  const button=(label,fn,variant="secondary")=>own(createButton({label,onPress:fn,variant},doc)).element;
  function operation(fn,message){
    try{fn();feedback.textContent=message;render(true);}
    catch(error){feedback.textContent=error.message||"No se pudo completar la operación.";}
  }
  function select(id){state.selectedId=id;for(const p of model.pathTo(id).slice(0,-1))state.expanded.add(p.id);render(true);}
  function render(focus=false){
    renderLife.reset();body.replaceChildren();
    if(state.selectedId&&!model.visible(state.selectedId))state.selectedId=null;
    const selected=state.selectedId?model.get(state.selectedId):null;
    const heading=E("h2",{text:selected?selected.title:"Páginas",attrs:{tabindex:-1}});
    const tree=own(createPageTreeView({roots:model.children(),children:id=>model.children(id),selectedId:state.selectedId,onSelect:select,expanded:state.expanded},doc));
    const navigation=own(createPanel({title:"Organización",content:tree.element},doc));
    const newTitle=own(createField({id:"if-ws-new-page-title",label:"Título de la nueva página"},doc));
    const newActions=E("div",{className:"if-ws-page-actions",children:[
      button("Nueva página",()=>operation(()=>{const p=model.create({id:allocateId(),title:newTitle.input.value});state.selectedId=p.id;},"Página creada en memoria."),"primary")
    ]});
    if(selected)newActions.appendChild(button("Nueva subpágina",()=>operation(()=>{const p=model.create({id:allocateId(),title:newTitle.input.value,parentPageId:selected.id});state.expanded.add(selected.id);state.selectedId=p.id;},"Subpágina creada en memoria.")));
    navigation.body.append(newTitle.element,newActions);
    const detail=E("article",{className:"if-ws-page-detail",children:[heading]});
    if(selected){
      const crumbs=E("nav",{className:"if-ws-page-crumbs",attrs:{"aria-label":"Jerarquía de página"}});
      for(const p of model.pathTo(selected.id))crumbs.appendChild(button(p.title,()=>select(p.id),"ghost"));
      detail.appendChild(crumbs);
      const title=own(createField({id:"if-ws-rename-page-title",label:"Nombre de la página",value:selected.title},doc));
      detail.append(title.element,button("Renombrar",()=>operation(()=>model.rename(selected.id,title.input.value),"Nombre actualizado.")));
      const destination=E("select",{className:"if-ui-input",attrs:{"aria-label":"Mover a"}});
      destination.appendChild(E("option",{text:"Raíz",attrs:{value:""}}));
      for(const p of model.snapshot().filter(p=>model.visible(p.id)&&!model.pathTo(p.id).some(a=>a.id===selected.id))){
        destination.appendChild(E("option",{text:model.pathTo(p.id).map(a=>a.title).join(" / "),attrs:{value:p.id}}));
      }
      destination.value=selected.parentPageId??"";
      const moveLabel=E("label",{className:"if-ws-page-setting",children:["Mover a",destination]});
      const siblings=model.children(selected.parentPageId),i=siblings.findIndex(p=>p.id===selected.id);
      const up=button("Subir",()=>operation(()=>model.move(selected.id,selected.parentPageId,siblings[i-1].id),"Orden actualizado."));
      up.disabled=i<=0;
      const down=button("Bajar",()=>operation(()=>model.move(selected.id,selected.parentPageId,siblings[i+2]?.id??null),"Orden actualizado."));
      down.disabled=i<0||i>=siblings.length-1;
      detail.append(moveLabel,E("div",{className:"if-ws-page-actions",children:[
        button("Mover",()=>operation(()=>{const parent=destination.value||null;model.move(selected.id,parent);if(parent)for(const p of model.pathTo(parent))state.expanded.add(p.id);},"Página movida.")),
        up,down,button("Duplicar página vacía",()=>operation(()=>{state.selectedId=model.duplicate(selected.id,allocateId()).id;},"Copia de estructura creada.")),
        button("Enviar a papelera",()=>operation(()=>{model.trash(selected.id);state.selectedId=null;},"Página archivada con sus subpáginas."),"danger")
      ]}));
      detail.appendChild(E("p",{text:"El editor de contenido se incorporará en la fase siguiente."}));
    }else detail.appendChild(E("p",{text:"Seleccione una página o cree una nueva."}));
    const trash=E("section",{className:"if-ws-page-trash",children:[E("h3",{text:"Papelera"})]});
    const archived=model.trashRoots();
    if(!archived.length)trash.appendChild(E("p",{text:"No hay páginas archivadas."}));
    for(const p of archived)trash.appendChild(button("Restaurar "+p.title,()=>operation(()=>{model.restore(p.id);state.selectedId=p.id;for(const a of model.pathTo(p.id).slice(0,-1))state.expanded.add(a.id);},"Página restaurada.")));
    detail.appendChild(trash);
    body.append(navigation.element,detail);
    if(focus)heading.focus({preventScroll:true});
  }
  render();
  return {element,destroy(){if(life.disposed)return;try{life.dispose();}finally{element.remove();}}};
}
