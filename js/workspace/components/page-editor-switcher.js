import {createElement as el} from "../../shared/dom/elements.js";
import {createButton} from "../../shared/ui/button.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createNativeBlockEditor} from "./native-block-editor.js";
import {createNativeEditorSession} from "../application/native-editor-session.js";
// Preferences are per canonical model and never persisted or shared between scopes.
const preferences=new WeakMap();
export function resolvePageEditor({preferred="rich",richAvailable=false,readOnly=false,nativePending=false}){
  return richAvailable&&!readOnly&&!nativePending&&preferred==="rich"?"rich":"native";
}
export function canSwitchPageEditor({suspendable,nativePending=false}){return suspendable===true&&!nativePending;}
export function createPageEditorSwitcher({richFactory,closeConsultation,...options},doc=globalThis.document){
  const {model}=options,session=createNativeEditorSession(model),life=createScopeLifecycle();
  const E=(tag,props)=>el(tag,props,doc);
  const element=E("section",{className:"if-ws-editor-switcher",attrs:{"aria-label":"Escritura de página"}});
  const status=E("p",{className:"if-ws-kicker",attrs:{role:"status","aria-live":"polite"}});
  const slot=E("div",{className:"if-ws-editor-slot"});
  let active=null,mode=null,attempted=false;
  const available=typeof richFactory==="function";
  const toggle=createButton({label:"Cambiar editor",variant:"ghost",onPress:()=>switchTo(mode==="rich"?"native":"rich")},doc);
  life.addCleanup(()=>toggle.destroy());
  if(available&&!model.readOnly)element.append(toggle.element,status);
  element.append(slot);
  function show(message=""){
    toggle.update({label:mode==="rich"?"Usar editor de texto alternativo":"Usar Tiptap",disabled:!available||model.readOnly});
    status.textContent=message||(mode==="rich"?"Editor enriquecido experimental.":"Editor alternativo local.");
  }
  function removeActive(){if(active){const old=active;active=null;old.destroy();}slot.replaceChildren();}
  function install(target){
    mode=target;
    const factory=target==="rich"?richFactory:createNativeBlockEditor;
    const candidate=factory(options,doc);
    active=candidate;slot.append(candidate.element);
    if(candidate.mount&&candidate.mount()!==true)throw new Error("No se pudo montar el editor.");
    show();return true;
  }
  function tryInstall(target){
    try{return install(target);}
    catch(error){
      // A live editor with pending content must remain reachable; no silent fallback.
      if(active&&active.canSuspend()!==true){show("El editor necesita recuperación antes de cambiar: "+error.message);return false;}
      removeActive();
      if(target!=="rich")throw error;
      preferences.set(model,"native");
      install("native");show("Tiptap no pudo iniciarse. Se conserva el documento en el editor alternativo.");return false;
    }
  }
  function switchTo(target){
    if(!active||target===mode)return false;
    if(!canSwitchPageEditor({suspendable:active.canSuspend(),nativePending:session.pending>0})){show("Resuelva el borrador o la composición antes de cambiar de editor.");return false;}
    if(target==="rich"&&resolvePageEditor({richAvailable:available,readOnly:model.readOnly,nativePending:session.pending>0})!=="rich")return false;
    if(closeConsultation&&!closeConsultation())return false;
    removeActive();
    if(tryInstall(target)){preferences.set(model,target);toggle.element.focus({preventScroll:true});return true;}
    return false;
  }
  return {element,mount(){
    if(life.disposed||!element.isConnected||attempted)return false;
    attempted=true;
    const target=resolvePageEditor({preferred:preferences.get(model)??"rich",richAvailable:available,readOnly:model.readOnly,nativePending:session.pending>0});
    tryInstall(target);return true;
  },canSuspend(){return !active||active.canSuspend()===true;},destroy(){if(life.disposed)return;try{removeActive();}finally{life.dispose();element.remove();}}};
}
