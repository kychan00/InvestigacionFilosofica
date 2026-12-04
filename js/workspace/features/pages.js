import { createElement as el } from "../../shared/dom/elements.js";
import { createScopeLifecycle } from "../../shared/lifecycle/scope.js";
import { createButton } from "../../shared/ui/button.js";
import { createField } from "../../shared/ui/field.js";
import { createPanel } from "../../shared/ui/panel.js";
import { createPageTreeView } from "../../shared/ui/page-tree.js";
import { PAGE_TEMPLATES, PAGE_ICONS, pageTemplate, pageIcon } from "../domain/page-templates.js";
import { createLocalReferenceCatalog } from "../application/local-reference-catalog.js";
import { createPageEditorSwitcher } from "../components/page-editor-switcher.js";

// Consumer of a scoped, in-memory model; no Firestore or rich editor.
export function createPagesView({model,state,documents,allocateId,allocateBlockId,onConsult,fixture,closeConsultation,onOpenItem,richEditorFactory},doc=globalThis.document){
  const life=createScopeLifecycle(), renderLife=createScopeLifecycle();
  life.addCleanup(()=>renderLife.dispose());
  const E=(tag,props)=>el(tag,props,doc);
  const element=E("section",{className:"if-ws-pages"});
  const feedback=E("p",{className:"if-ws-page-feedback",attrs:{role:"status","aria-live":"polite"}});
  const body=E("div",{className:"if-ws-page-body"});
  element.append(E("p",{text:"Páginas de prueba · los cambios se pierden al recargar."}),feedback,body);
  let editor=null;
  const canSuspend=()=>!editor||editor.canSuspend();
  const own=c=>{renderLife.addCleanup(()=>c.destroy());return c;};
  const button=(label,fn,variant="secondary")=>own(createButton({label,onPress:fn,variant},doc)).element;
  function operation(fn,message){
    if(!canSuspend()||(closeConsultation&&!closeConsultation()))return;
    try{fn();feedback.textContent=message;render(true);}
    catch(error){feedback.textContent=error.message||"No se pudo completar la operación.";}
  }
  function select(id){if(!canSuspend()||!model.visible(id)||(closeConsultation&&!closeConsultation()))return;state.selectedId=id;state.recents.visit(id);for(const p of model.pathTo(id).slice(0,-1))state.expanded.add(p.id);render(true);}
  function render(focus=false){
    renderLife.reset();editor=null;body.replaceChildren();
    if(state.selectedId&&!model.visible(state.selectedId))state.selectedId=null;
    const selected=state.selectedId?model.get(state.selectedId):null;
    if(selected)state.recents.visit(selected.id);
    const heading=E("h2",{text:selected?selected.title:"Páginas",attrs:{tabindex:-1}});
    const tree=own(createPageTreeView({roots:model.children(),children:id=>model.children(id),selectedId:state.selectedId,onSelect:select,expanded:state.expanded,iconFor:p=>pageIcon(p.icon).glyph},doc));
    const navigation=own(createPanel({title:"Organización",content:tree.element},doc));
    const newTitle=own(createField({id:"if-ws-new-page-title",label:"Título de la nueva página"},doc));
    function choice(label,options,value){
      const select=E("select",{className:"if-ui-input",attrs:{"aria-label":label},children:options.map(o=>E("option",{text:o.label,attrs:{value:o.id}}))});
      select.value=value;
      return {select,element:E("label",{className:"if-ws-page-setting",children:[label,select]})};
    }
    const template=choice("Plantilla opcional",PAGE_TEMPLATES,"free");
    const templateHint=E("p",{className:"if-ws-kicker",text:pageTemplate("free").description});
    renderLife.listen(template.select,"change",()=>{templateHint.textContent=pageTemplate(template.select.value).description;});
    function shortcuts(label,items){
      if(!items.length)return;
      const section=E("section",{className:"if-ws-page-shortcuts",children:[E("h3",{text:label})]});
      for(const p of items)section.appendChild(button(p.title,()=>select(p.id),"ghost"));
      navigation.body.appendChild(section);
    }
    shortcuts("Favoritos",model.favorites());
    shortcuts("Recientes",state.recents.list(model));
    const newActions=E("div",{className:"if-ws-page-actions",children:[
      button("Nueva página",()=>operation(()=>{const p=model.create({id:allocateId(),title:newTitle.input.value,templateId:template.select.value});state.selectedId=p.id;},"Página creada en memoria."),"primary")
    ]});
    if(selected)newActions.appendChild(button("Nueva subpágina",()=>operation(()=>{const p=model.create({id:allocateId(),title:newTitle.input.value,templateId:template.select.value,parentPageId:selected.id});state.expanded.add(selected.id);state.selectedId=p.id;},"Subpágina creada en memoria.")));
    navigation.body.append(newTitle.element,template.element,templateHint,newActions);
    const detail=E("article",{className:"if-ws-page-detail",children:[heading]});
    if(selected){
      const crumbs=E("nav",{className:"if-ws-page-crumbs",attrs:{"aria-label":"Jerarquía de página"}});
      for(const p of model.pathTo(selected.id))crumbs.appendChild(button(p.title,()=>select(p.id),"ghost"));
      detail.appendChild(crumbs);
      const title=own(createField({id:"if-ws-rename-page-title",label:"Nombre de la página",value:selected.title},doc));
      detail.append(title.element,button("Renombrar",()=>operation(()=>model.rename(selected.id,title.input.value),"Nombre actualizado.")));
      const icon=choice("Icono de página",PAGE_ICONS,selected.icon);
      detail.append(icon.element,button("Cambiar icono",()=>operation(()=>model.customize(selected.id,{icon:icon.select.value}),"Icono actualizado.")),
        button(selected.favorite?"Quitar de favoritos":"Añadir a favoritos",()=>operation(()=>model.customize(selected.id,{favorite:!selected.favorite}),"Favoritos actualizados.")));
      const document=documents.open(selected);
      const references=fixture?createLocalReferenceCatalog({scope:document.scope,pages:model,fixture,pageId:selected.id}):null;
      editor=own(createPageEditorSwitcher({model:document,allocateId:allocateBlockId,references,richFactory:richEditorFactory,closeConsultation,onOpenReference:(ref,opener)=>{
        if(!canSuspend())return;
        const item=references?.resolve(ref);
        if(!item){feedback.textContent="Referencia no disponible; se conserva el vínculo.";return;}
        if(ref.kind==="page")select(ref.id);
        else onOpenItem?.(item,opener);
      }},doc));
      detail.appendChild(editor.element);
      if(onConsult){const consult=button("Consultar fuente ficticia",()=>{if(canSuspend())onConsult(consult);});detail.appendChild(consult);}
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
        button("Enviar a papelera",()=>operation(()=>{const affected=model.snapshot().filter(p=>model.visible(p.id)&&model.pathTo(p.id).some(a=>a.id===selected.id)).map(p=>p.id);if(documents.hasPending(affected))throw new Error("Resuelva los borradores de esta página y sus subpáginas antes de archivarlas.");model.trash(selected.id);state.selectedId=null;},"Página archivada con sus subpáginas."),"danger")
      ]}));
      detail.appendChild(E("p",{text:"Modelo de bloques local · editor provisional. Sin persistencia remota."}));
    }else detail.appendChild(E("p",{text:"Seleccione una página o cree una nueva."}));
    const trash=E("section",{className:"if-ws-page-trash",children:[E("h3",{text:"Papelera"})]});
    const archived=model.trashRoots();
    if(!archived.length)trash.appendChild(E("p",{text:"No hay páginas archivadas."}));
    for(const p of archived)trash.appendChild(button("Restaurar "+p.title,()=>operation(()=>{model.restore(p.id);state.selectedId=p.id;for(const a of model.pathTo(p.id).slice(0,-1))state.expanded.add(a.id);},"Página restaurada.")));
    detail.appendChild(trash);
    body.append(navigation.element,detail);
    if(element.isConnected)editor?.mount();
    if(focus)heading.focus({preventScroll:true});
  }
  render();
  return {element,mount(){return editor?.mount()??true;},canSuspend,destroy(){if(life.disposed)return;try{life.dispose();}finally{element.remove();}}};
}
