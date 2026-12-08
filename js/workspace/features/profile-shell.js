import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {createCard} from "../../shared/ui/panel.js";
import {createShellNavigation} from "../navigation/shell-navigation.js";

const labels=Object.freeze({home:"Mi mesa",recent:"Recientes",projects:"Proyectos",library:"Biblioteca",notebook:"Cuaderno",pages:"Páginas",document:"Documento"});
const appearances=new Set(["default","territory","marginalia","observatory"]);
const primary=Object.freeze([["projects","Organizar","Ver proyectos"],["library","Consultar","Consultar biblioteca"],["pages","Escribir","Consultar páginas"]]);
// UI composition only. Factories are trusted application code, not a remote
// payload or authorization proof. No fixture, SDK, editor or writes here.
export function createProfileWorkspaceShell({ownerUid,signal,views={},projectIds=[],initialProject=null,appearance={}}={},doc=globalThis.document){
 if(typeof ownerUid!=="string"||!ownerUid||!signal||typeof signal.addEventListener!=="function"||typeof signal.aborted!=="boolean")throw new TypeError("Owner lifetime required");
 if(!views||typeof views!=="object"||Object.keys(views).some(k=>!Object.hasOwn(labels,k)||k==="home"||typeof views[k]!=="function"))throw new TypeError("Invalid view factories");
 const allowedProjects=new Set(projectIds),factories=Object.freeze({...views}),navigation=createShellNavigation({projectIds,initialProject}),life=createScopeLifecycle();
 const E=(tag,options)=>el(tag,options,doc);
 const element=E("section",{className:"if-ui-root if-ws-shell if-ws-profile-shell",attrs:{"aria-label":"Mesa de Trabajo"}});
 const heading=E("h2",{className:"if-ws-title",text:labels.home,attrs:{tabindex:-1}});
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
 function setMenu(open){
  element.classList.toggle("if-ws-menu-open",open);
  toggle.element.setAttribute("aria-expanded",String(open));
  toggle.update({label:open?"Ocultar navegación":"Mostrar navegación"});
 }
 toggle.element.setAttribute("aria-expanded","false");
 const main=E("div",{className:"if-ws-main",children:[heading,back.element,slot]});
 element.append(E("header",{className:"if-ws-header",children:[E("strong",{className:"if-ws-brand",text:"Investigación Filosófica"}),toggle.element]}),notice,E("div",{className:"if-ws-layout",children:[nav,main]}));
 for(const route of Object.keys(labels).filter(k=>k==="home"||k!=="document"&&Object.hasOwn(factories,k))){
  const b=button(labels[route],()=>navigate(route));buttons.set(route,b);nav.appendChild(b.element);
 }
 function home(scope){
  const grid=E("div",{className:"if-ws-intentions"});
  for(const [route,title,action] of primary){
   if(!Object.hasOwn(factories,route))continue;
   const b=button(action,()=>navigate(route),scope);
   const card=createCard({title,actions:b.element},doc);scope.addCleanup(()=>card.destroy());grid.appendChild(card.element);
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
  back.element.hidden=!navigation.canGoBack;
  for(const [key,b] of buttons){if(key===navigation.state.route)b.element.setAttribute("aria-current","page");else b.element.removeAttribute("aria-current");}
  notice.textContent=active.canSuspend?"":"Consulta de solo lectura.";setMenu(false);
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
  finally{slot.replaceChildren();heading.textContent="";notice.textContent="";element.replaceChildren();element.remove();container=null;}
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
