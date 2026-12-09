import { createElement as el } from "../../shared/dom/elements.js";
import { createScopeLifecycle } from "../../shared/lifecycle/scope.js";
import { createButton } from "../../shared/ui/button.js";
import { createCard, createPanel } from "../../shared/ui/panel.js";
import { createStateView } from "../../shared/ui/state-view.js";
import { createOverlayCoordinator } from "../../shared/ui/overlay.js";
import { createPresentationHost } from "../../shared/ui/presentation-host.js";
import { createShellNavigation } from "../navigation/shell-navigation.js";
import { createPageTree } from "../domain/page-tree.js";
import { createPagesView } from "./pages.js";
import { createPageRecents } from "../application/page-recents.js";
import { createPageDocuments } from "../application/page-documents.js";

const labels=Object.freeze({home:"Mi mesa",recent:"Recientes",projects:"Proyectos",library:"Biblioteca",notebook:"Cuaderno",pages:"Páginas",document:"Documento de ejemplo"});
const themes=Object.freeze([["default","Predeterminado"],["territory","Territorio"],["marginalia","Marginalia"],["observatory","Observatorio"]]);

// Explicitly enabled synthetic preview only. No auth, Firebase, editor or storage.
export function createWorkspaceShell({ enabled=false, fixture, richEditorFactory }={},doc=globalThis.document) {
  const life=createScopeLifecycle();
  const element=el("div",{className:"if-ui-root if-ws-shell"},doc);
  if(!enabled) {
    element.appendChild(el("p",{text:"La mesa de trabajo todavía no está habilitada."},doc));
    return {element,mount:()=>false,destroy(){life.dispose();element.remove();}};
  }
  if(!fixture || fixture.synthetic!==true || !Array.isArray(fixture.projects) || !fixture.projects.length ||
      !Array.isArray(fixture.sources) || !Array.isArray(fixture.notes)) throw new TypeError("Synthetic fixture required");
  const navigation=createShellNavigation({projectIds:fixture.projects.map(p=>p.id),initialProject:fixture.projects[0].id});
  const pageModels=new Map();
  let pageSequence=0, blockSequence=0, pageScope="personal";
  function pageContext(key){
    if(!pageModels.has(key)){
      const scope=key==="personal"?{scopeKind:"personal"}:{scopeKind:"project",projectId:key.slice("project:".length)};
      pageModels.set(key,{model:createPageTree(),documents:createPageDocuments({scope,allocateId:()=>"local-block-"+(++blockSequence)}),state:{selectedId:null,expanded:new Set(),recents:createPageRecents()}});
    }
    return pageModels.get(key);
  }
  const pageLife=createScopeLifecycle();
  let activePages=null;
  const canSuspend=()=>!activePages||activePages.canSuspend();
  life.addCleanup(()=>pageLife.dispose());
  const own=(instance,scope=life)=>{scope.addCleanup(()=>instance.destroy());return instance;};
  const E=(tag,options)=>el(tag,options,doc);
  const button=(label,onPress,scope=life,variant="secondary")=>own(createButton({label,onPress,variant},doc),scope);
  const nav=E("nav",{className:"if-ws-nav",attrs:{"aria-label":"Mesa de trabajo"}});
  const navToggle=button("Mostrar navegación",()=>{
    const expanded=navToggle.element.getAttribute("aria-expanded")==="true";
    setMenu(!expanded);
  });
  navToggle.element.setAttribute("aria-controls","if-ws-preview-navigation");
  nav.id="if-ws-preview-navigation";
  function setMenu(expanded){
    element.classList.toggle("if-ws-menu-open",expanded);
    navToggle.element.setAttribute("aria-expanded",String(expanded));
    navToggle.update({label:expanded?"Ocultar navegación":"Mostrar navegación"});
  }
  setMenu(false);
  const navButtons=new Map();
  for(const route of ["home","recent","projects","library","notebook","pages"]){
    const b=button(labels[route],()=>go(route));
    navButtons.set(route,b);nav.appendChild(b.element);
  }
  const projectLabel=E("p",{className:"if-ws-project-label"});
  nav.appendChild(projectLabel);
  const title=E("h1",{className:"if-ws-title",attrs:{tabindex:-1}});
  const breadcrumb=E("p",{className:"if-ws-breadcrumb",attrs:{"aria-label":"Ubicación actual"}});
  const back=button("Regresar",()=>goBack());
  const view=E("div",{className:"if-ws-view"});
  const inlineSlot=E("div",{className:"if-ws-inline"});
  const main=E("main",{className:"if-ws-main",children:[breadcrumb,title,back.element,view,inlineSlot]});
  const host=own(createPresentationHost({main,inlineSlot,coordinator:createOverlayCoordinator(doc),fallbackFocus:title,canLeaveMain:canSuspend},doc));
  const layout=E("div",{className:"if-ws-layout",children:[nav,host.element]});
  function select(label,options,value,onChange){
    const input=E("select",{className:"if-ui-input",attrs:{"aria-label":label},children:options.map(([value,text])=>E("option",{text,attrs:{value}}))});
    input.value=value;life.listen(input,"change",()=>onChange(input.value));
    return E("label",{className:"if-ws-setting",children:[label,input]});
  }
  element.dataset.profileShell="marginalia";element.dataset.theme="light";
  const appearance=select("Apariencia",themes,"marginalia",value=>element.dataset.profileShell=value);
  const light=select("Luminosidad",[["light","Claro"],["dark","Oscuro"]],"light",value=>element.dataset.theme=value);
  const header=E("header",{className:"if-ws-header",children:[
    E("div",{className:"if-ws-brand",children:[E("span",{text:"❦",attrs:{"aria-hidden":true}}),E("strong",{text:"Investigación Filosófica"})]}),
    navToggle.element,E("div",{className:"if-ws-settings",children:[appearance,light]})
  ]});
  const preview=E("p",{className:"if-ws-preview",text:"Vista previa local · datos ficticios · cambios de páginas solo en memoria. No se guardan al recargar."});
  element.append(header,preview,layout);
  function closeConsultation(){
    return !host.state||host.requestClose("navigation");
  }
  function go(route,projectId=navigation.state.projectId){
    if(!canSuspend()||!closeConsultation()||!navigation.navigate(route,projectId))return false;
    setMenu(false);render(true);return true;
  }
  function goBack(){
    if(!canSuspend()||!closeConsultation()||!navigation.back())return false;
    setMenu(false);render(true);return true;
  }
  function card(title,subtitle,body,actions){
    const panel=own(createCard({title,subtitle,content:body,actions},doc),pageLife);
    return panel.element;
  }
  function action(label,callback,variant="secondary"){return button(label,callback,pageLife,variant).element;}
  function text(value){return E("p",{text:value});}
  function openItem(item,opener){
    if(!canSuspend()||!closeConsultation())return;
    const node=E("article",{className:"if-ws-reading",children:[text(item.subtitle),text(item.text)]});
    host.measure(host.element.getBoundingClientRect().width);
    host.open({id:item.id,title:item.title,node,opener,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"side"});
  }
  function consultationCard(item){
    const b=button("Consultar "+item.title,()=>openItem(item,b.element),pageLife);
    return card(item.title,item.subtitle,text(item.summary),b.element);
  }
  function render(focus=false){
    pageLife.reset();activePages=null;view.replaceChildren();
    const {route,projectId}=navigation.state;
    const project=fixture.projects.find(p=>p.id===projectId);
    title.textContent=labels[route];breadcrumb.textContent="Mesa de trabajo"+(route==="home"?"":" / "+labels[route])+(project&&route!=="home"?" / "+project.title:"");
    projectLabel.textContent=project?"Proyecto actual · "+project.title:"Sin proyecto seleccionado";
    back.element.hidden=!navigation.canGoBack;
    for(const [key,b] of navButtons){if(key===route)b.element.setAttribute("aria-current","page");else b.element.removeAttribute("aria-current");}
    const append=(...nodes)=>view.append(...nodes);
    if(route==="home"){
      append(E("p",{className:"if-ws-kicker",text:"GABINETE PERSONAL"}),E("p",{className:"if-ws-intro",text:"Organice su investigación, consulte sus materiales y continúe trabajando desde un solo lugar."}));
      const cards=E("div",{className:"if-ws-intentions"});
      for(const [name,desc,target,cta] of [
        ["Organizar","Reúna sus proyectos y materiales.","projects","Ver proyectos"],
        ["Consultar","Acceda a sus fuentes y notas.","library","Ver biblioteca"],
        ["Escribir","Cree una página y comience a escribir.","pages","Escribir una página"]
      ]) cards.appendChild(card(name,"",text(desc),action(cta,()=>go(target))));
      append(cards,card("Continuar investigación",project.title,text(project.description),action("Continuar trabajando",()=>go("document"),"primary")));
      const favorites=E("div",{className:"if-ws-intentions"});
      for(const [key,ctx] of pageModels)for(const page of ctx.model.favorites())favorites.appendChild(card(page.title,key==="personal"?"Personal":fixture.projects.find(p=>"project:"+p.id===key)?.title||"Proyecto",text("Página favorita"),action("Abrir favorita "+page.title,()=>{if(!canSuspend()||!closeConsultation())return;pageScope=key;ctx.state.selectedId=page.id;for(const p of ctx.model.pathTo(page.id).slice(0,-1))ctx.state.expanded.add(p.id);go("pages");})));
      if(favorites.childElementCount)append(E("h2",{text:"Favoritos"}),favorites);
    }else if(route==="projects"){
      for(const p of fixture.projects)append(card(p.title,"Proyecto ficticio",text(p.description),action("Abrir "+p.title,()=>go("document",p.id))));
    }else if(route==="recent"){
      append(card("Última lectura",project.title,text(project.description),action("Continuar trabajando",()=>go("document"))));
      for(const [key,ctx] of pageModels)for(const page of ctx.state.recents.list(ctx.model))append(card(page.title,key==="personal"?"Personal":fixture.projects.find(p=>"project:"+p.id===key)?.title||"Proyecto",text("Página reciente · sesión local"),action("Abrir página "+page.title,()=>{if(!canSuspend()||!closeConsultation())return;pageScope=key;ctx.state.selectedId=page.id;for(const p of ctx.model.pathTo(page.id).slice(0,-1))ctx.state.expanded.add(p.id);go("pages");})));
    }else if(route==="pages"){
      const scopeSelect=E("select",{className:"if-ui-input",attrs:{"aria-label":"Ámbito de páginas"},children:[
        E("option",{text:"Personal",attrs:{value:"personal"}}),
        ...fixture.projects.map(p=>E("option",{text:p.title,attrs:{value:"project:"+p.id}}))
      ]});
      scopeSelect.value=pageScope;
      pageLife.listen(scopeSelect,"change",()=>{if(!canSuspend()||!closeConsultation()){scopeSelect.value=pageScope;return;}pageScope=scopeSelect.value;render(true);});
      const ctx=pageContext(pageScope);
      const source=fixture.sources.find(s=>s.projectId===(pageScope==="personal"?projectId:pageScope.slice("project:".length)));
      activePages=own(createPagesView({...ctx,fixture,richEditorFactory,closeConsultation,onOpenItem:openItem,onConsult:source?opener=>openItem(source,opener):null,allocateId:()=>"local-page-"+(++pageSequence),allocateBlockId:()=>"local-block-"+(++blockSequence)},doc),pageLife);
      append(E("label",{className:"if-ws-page-setting",children:["Ámbito de páginas",scopeSelect]}),activePages.element);
      if(element.isConnected)activePages.mount();
    }else if(route==="document"){
      append(E("article",{className:"if-ws-reading",children:[E("h2",{text:project.documentTitle}),text(project.documentText),E("p",{className:"if-ws-kicker",text:"Documento de ejemplo · edición no disponible todavía"})]}));
      const source=fixture.sources.find(s=>s.projectId===projectId);
      if(source)append(consultationCard(source));
      append(action("Consultar cuaderno",()=>go("notebook")));
    }else{
      const list=(route==="library"?fixture.sources:fixture.notes).filter(i=>i.projectId===projectId);
      if(list.length)for(const item of list)append(consultationCard(item));
      else append(own(createStateView({state:"empty",title:"No hay materiales de ejemplo"},doc),pageLife).element);
    }
    if(focus)title.focus({preventScroll:true});
  }
  render();
  return {element, mount(){if(!element.isConnected||life.disposed)return false;host.mount();host.measure(host.element.getBoundingClientRect().width);activePages?.mount();return true;},
    destroy(){if(life.disposed)return;try{life.dispose();}finally{element.remove();}}};
}
