import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {createCard} from "../../shared/ui/panel.js";
import {createShellNavigation} from "../navigation/shell-navigation.js";

const labels=Object.freeze({home:"Mi mesa",recent:"Recientes",projects:"Proyectos",library:"Biblioteca",notebook:"Cuaderno",pages:"Páginas",document:"Documento"});
const appearances=new Set(["default","territory","marginalia","observatory"]);
const primary=Object.freeze([
 ["projects","Proyectos","Organice sus preguntas, materiales y líneas de investigación.","Ver proyectos"],
 ["library","Biblioteca","Vuelva a las obras que acompañan su trabajo.","Consultar biblioteca"],
 ["pages","Páginas","Escriba y continúe sus ideas en un mismo lugar.","Consultar páginas"]
]);
const descriptions=Object.freeze({home:"Elija por dónde continuar su investigación.",recent:"Retome sus materiales más recientes.",projects:"Consulte sus investigaciones y abra sus materiales.",library:"Explore las obras guardadas en su archivo.",notebook:"Lea sus notas y citas en contexto.",pages:"Organice sus páginas y continúe escribiendo.",document:"Consulte los materiales de este proyecto."});
// UI composition only. Factories are trusted application code, not a remote
// payload or authorization proof. No fixture, SDK, editor or writes here.
export function createProfileWorkspaceShell({ownerUid,signal,views={},projectIds=[],initialProject=null,appearance={},onExit=null}={},doc=globalThis.document){
 if(typeof ownerUid!=="string"||!ownerUid||!signal||typeof signal.addEventListener!=="function"||typeof signal.aborted!=="boolean")throw new TypeError("Owner lifetime required");
 if(!views||typeof views!=="object"||Object.keys(views).some(k=>!Object.hasOwn(labels,k)||k==="home"||typeof views[k]!=="function"))throw new TypeError("Invalid view factories");
 if(onExit!==null&&typeof onExit!=="function")throw new TypeError("Invalid profile exit");
 const allowedProjects=new Set(projectIds),factories=Object.freeze({...views}),navigation=createShellNavigation({projectIds,initialProject}),life=createScopeLifecycle();
 const E=(tag,options)=>el(tag,options,doc);
 const element=E("section",{className:"if-ui-root if-ws-shell if-ws-profile-shell",attrs:{"aria-label":"Mesa de Trabajo"}});
 const heading=E("h2",{className:"if-ws-title",text:labels.home,attrs:{tabindex:-1}});
 const intro=E("p",{className:"if-ws-intro",text:descriptions.home});
 const notice=E("p",{className:"if-ws-preview",attrs:{role:"status","aria-live":"polite"}});
 const nav=E("nav",{className:"if-ws-nav",attrs:{"aria-label":"Navegación de Mesa de Trabajo"}});
 const slot=E("div",{className:"if-ws-view"});
 const buttons=new Map();
 let mounted=false,closed=false,active=null,container=null,viewLife=null,transitioning=false;
 function setAppearance(value={}){
  if(closed||signal.aborted)return false;
  const profileShell=appearances.has(value?.profileShell)?value.profileShell:"default";
  const theme=value?.theme==="dark"?"dark":"light";
  if(element.dataset.profileShell!==profileShell)element.dataset.profileShell=profileShell;
  if(element.dataset.theme!==theme)element.dataset.theme=theme;
  return true;
 }
 setAppearance(appearance);
 const button=(label,onPress,scope=life)=>{
  const b=createButton({label,onPress},doc);scope.addCleanup(()=>b.destroy());return b;
 };
 const back=button("Regresar",()=>goBack());
 const toggle=button("Mostrar navegación",()=>{const open=toggle.element.getAttribute("aria-expanded")!=="true";setMenu(open);});
 const exit=onExit?button("Volver al perfil",()=>{if(live()&&canSuspend())onExit();}):null;
 nav.id="if-ws-profile-nav";
 toggle.element.setAttribute("aria-controls",nav.id);
 function setMenu(open){
  element.classList.toggle("if-ws-menu-open",open);
  toggle.element.setAttribute("aria-expanded",String(open));
  toggle.update({label:open?"Ocultar navegación":"Mostrar navegación"});
 }
 toggle.element.setAttribute("aria-expanded","false");
 const hero=E("div",{className:"if-ws-main-heading",children:[E("div",{className:"if-ws-main-heading-copy",children:[E("p",{className:"if-ws-kicker",text:"GABINETE DE INVESTIGACIÓN"}),heading,intro]}),back.element]});
 const main=E("div",{className:"if-ws-main",children:[hero,slot]});
 element.append(E("header",{className:"if-ws-header",children:[E("div",{className:"if-ws-identity",children:[E("span",{className:"if-ws-emblem",text:"Φ",attrs:{"aria-hidden":"true"}}),E("div",{children:[E("span",{className:"if-ws-overline",text:"INVESTIGACIÓN FILOSÓFICA"}),E("strong",{className:"if-ws-brand",text:"Mesa de Trabajo"})]})]}),E("div",{className:"if-ws-header-actions",children:[toggle.element,...(exit?[exit.element]:[])]})]}),notice,E("div",{className:"if-ws-layout",children:[E("aside",{className:"if-ws-sidebar",children:[E("p",{className:"if-ws-side-label",text:"SU ESCRITORIO"}),nav,E("p",{className:"if-ws-side-foot",text:"Lea · relacione · escriba"})]}),main]}));
 for(const route of Object.keys(labels).filter(k=>k==="home"||k!=="document"&&Object.hasOwn(factories,k))){
  const b=button(labels[route],()=>navigate(route));buttons.set(route,b);nav.appendChild(b.element);
 }
 function home(scope){
  const grid=E("div",{className:"if-ws-intentions"});
  for(const [route,title,description,action] of primary){
   if(!Object.hasOwn(factories,route))continue;
   const b=button(action,()=>navigate(route),scope);
   const card=createCard({title,subtitle:description,content:E("div",{className:"if-ws-card-action",children:[b.element]})},doc);scope.addCleanup(()=>card.destroy());grid.appendChild(card.element);
  }
  if(!grid.childElementCount)grid.appendChild(E("p",{text:"Aún no hay consultas disponibles en esta sesión."}));
  return {element:grid,destroy(){}};
 }
 function live(){return mounted&&!closed&&!signal.aborted;}
 function cleanup(candidate,scope){
  try{scope?.dispose();}catch{/* Remaining cleanup already attempted. */}
  finally{try{candidate?.destroy?.();}catch{/* Do not expose provider errors. */}}
 }
 function prepare(state){
  const scope=createScopeLifecycle();let view;
  try{
   view=state.route==="home"?home(scope):factories[state.route]?.(Object.freeze({ownerUid,route:state.route,projectId:state.projectId,signal:scope.capture().signal,navigate:scope.guard(navigate)}));
   if(!view||view.element?.ownerDocument!==doc||view.element.isConnected||typeof view.destroy!=="function")throw Error("Invalid view");
   return {view,scope};
  }catch{cleanup(view,scope);return null;}
 }
 function install(next,focus){
  const old=active,oldLife=viewLife;active=null;viewLife=null;
  cleanup(old,oldLife);
  if(!live()){cleanup(next.view,next.scope);return false;}
  active=next.view;viewLife=next.scope;
  slot.replaceChildren(active.element);
  heading.textContent=labels[navigation.state.route];
  element.dataset.route=navigation.state.route;
  intro.textContent=descriptions[navigation.state.route];
  back.element.hidden=!navigation.canGoBack;
  for(const [key,b] of buttons){if(key===navigation.state.route)b.element.setAttribute("aria-current","page");else b.element.removeAttribute("aria-current");}
  notice.textContent=navigation.state.route==="home"||active.canSuspend?"":"Consulta de solo lectura.";setMenu(false);
  if(focus)heading.focus({preventScroll:true});
  return true;
 }
 function canSuspend(){try{return !active?.canSuspend||active.canSuspend()===true;}catch{return false;}}
 function change(state,commit){
  if(!live()||transitioning||!state||!Object.hasOwn(labels,state.route)||state.route!=="home"&&!Object.hasOwn(factories,state.route))return false;
  if(!canSuspend()){notice.textContent="Guarde o resuelva los cambios antes de continuar.";return false;}
  transitioning=true;
  try{
   const next=prepare(state);
   if(!next){if(live())notice.textContent="No se pudo abrir la consulta. Vuelva a intentarlo.";return false;}
   if(!live()||!commit()){cleanup(next.view,next.scope);return false;}
   return install(next,true);
  }finally{transitioning=false;}
 }
 function navigate(route,projectId=navigation.state.projectId){
  if(projectId!==null&&!allowedProjects.has(projectId)||route==="document"&&projectId===null)return false;
  if(live()&&navigation.state.route===route&&navigation.state.projectId===projectId)return true;
  return change({route,projectId},()=>navigation.navigate(route,projectId));
 }
 function goBack(){return change(navigation.previous,()=>navigation.back());}
 function destroy(){
  if(closed)return;closed=true;mounted=false;
  signal.removeEventListener("abort",destroy);
  try{cleanup(active,viewLife);active=null;viewLife=null;life.dispose();}
  finally{slot.replaceChildren();heading.textContent="";intro.textContent="";notice.textContent="";element.replaceChildren();element.remove();container=null;}
 }
 function mount(target){
  if(closed||signal.aborted||mounted||target?.ownerDocument!==doc||!target.isConnected)return false;
  container=target;mounted=true;
  try{
   const next=prepare(navigation.state);
   if(!next||!live()){if(next)cleanup(next.view,next.scope);destroy();return false;}
   container.appendChild(element);
   return install(next,false);
  }catch{destroy();return false;}
 }
 if(signal.aborted)destroy();else signal.addEventListener("abort",destroy,{once:true});
 return Object.freeze({element,ownerUid,mount,navigate,back:goBack,destroy,setAppearance,canSuspend,get mounted(){return live()&&element.isConnected;},get state(){return live()?navigation.state:null;}});
}
