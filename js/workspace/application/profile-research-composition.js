import {createProfileWorkspaceShell} from "../features/profile-shell.js?v=20261209-gabinete-v1";
import {createProfileResearchReader} from "./profile-research-reader.js";
import {createElement as el} from "../../shared/dom/elements.js";
import {createScopeLifecycle} from "../../shared/lifecycle/scope.js";
import {createButton} from "../../shared/ui/button.js";
import {createStateView} from "../../shared/ui/state-view.js";
import {createPersistentPagesView} from "../features/persistent-pages.js";

export async function createProfileResearchComposition({ownerUid,signal,isCurrent,readCollection,readDocument,openLegacy=null,openProfileHome=null,openPages=null,richFactory=null},doc=globalThis.document){
 const reader=createProfileResearchReader({ownerUid,signal,isCurrent,readCollection,readDocument});
 const projects=await reader.listProjects(signal);
 if(signal.aborted||!isCurrent())throw Error("Private consultation unavailable");
 const E=(tag,props)=>el(tag,props,doc);
 const limited=()=>E("p",{className:"if-ws-kicker",text:"Vista parcial: se muestran hasta 100 registros. Consulte el archivo original para ver el resto."});
 function view(ctx,load,render,contextLabel=""){
  const life=createScopeLifecycle(),token=life.capture(),element=E("section",{className:"if-ws-reading"});
  if(contextLabel)element.appendChild(E("p",{className:"if-ws-kicker",text:contextLabel}));
  const state=createStateView({state:"loading"},doc);life.addCleanup(()=>state.destroy());element.appendChild(state.element);
  const items=E("div",{className:"if-ws-view"});element.appendChild(items);
  const live=()=>life.isCurrent(token)&&!ctx.signal.aborted&&!signal.aborted&&isCurrent();
  function destroy(){if(life.disposed)return;try{life.dispose();}finally{items.replaceChildren();element.replaceChildren();element.remove();}}
  life.listen(ctx.signal,"abort",destroy);
  life.listen(signal,"abort",destroy);
  function button(label,fn){const b=createButton({label,onPress:()=>{if(live())fn();}},doc);life.addCleanup(()=>b.destroy());return b.element;}
  Promise.resolve().then(()=>{if(!live())return null;return load();}).then(data=>{
   if(!data||!live())return;
   state.update({state:data.items.length?"ready":"empty",title:data.items.length?"":"No hay registros disponibles"});
   for(const item of data.items)items.appendChild(render(item,button));
   if(data.limited)items.appendChild(limited());
  }).catch(()=>{if(live()){items.replaceChildren();state.update({state:"error",title:"No se pudo consultar el archivo",message:"Vuelva a abrir la consulta desde la Mesa de Trabajo."});}});
  return {element,destroy};
 }
 function article(title,body){return E("article",{className:"if-ui-panel",children:[E("h3",{text:title}),...body.filter(Boolean)]});}
 function work(w){return article(w.title,[w.authors&&E("p",{text:w.authors}),w.year&&E("p",{text:w.year})]);}
 function note(n){return article(n.title,n.unavailable?[E("p",{text:"Conserve el registro original; esta vista no admite su formato."})]:[
  E("p",{text:n.source}),E("p",{text:n.locatorType+": "+n.locator}),n.edition&&E("p",{text:n.edition}),n.translator&&E("p",{text:"Traductor: "+n.translator}),
  E(n.type==="quote"?"blockquote":"p",{className:"if-ws-notebook-consultation-body",text:n.body})]);}
 const projectLabel=id=>id===null?"Páginas personales":"Proyecto · "+(projects.items.find(p=>p.id===id)?.title??"No seleccionado");
 function legacy(button,area,projectId,label){
  if(typeof openLegacy!=="function")return null;
  return button(label,()=>{if(!signal.aborted&&isCurrent())openLegacy({area,projectId});});
 }
 function projectCard(p,button,ctx){
  const extra=E("div",{className:"if-ws-project-tools",attrs:{hidden:true},children:[
   button("Consultar obras",()=>ctx.navigate("document",p.id)),
   button("Consultar notas",()=>ctx.navigate("notebook",p.id)),
   legacy(button,"notes",p.id,"Abrir cuaderno"),
   legacy(button,"atlas",p.id,"Abrir Atlas"),
   legacy(button,"board",p.id,"Abrir Tabloide")].filter(Boolean)});
  const reveal=button("Más herramientas",()=>{
   extra.hidden=!extra.hidden;
   reveal.setAttribute("aria-expanded",String(!extra.hidden));
   reveal.textContent=extra.hidden?"Más herramientas":"Ocultar herramientas";
  });
  reveal.setAttribute("aria-expanded","false");
  const main=legacy(button,"works",p.id,"Abrir proyecto")??button("Abrir proyecto",()=>ctx.navigate("document",p.id));
  return E("article",{className:"if-ui-panel if-ws-project-card",children:[
   E("span",{className:"if-ws-project-eyebrow",text:"PROYECTO DE INVESTIGACIÓN"}),
   E("h3",{text:p.title}),
   p.description&&E("p",{className:"if-ws-project-description",text:p.description}),
   p.question&&E("p",{className:"if-ws-project-question",text:p.question}),
   E("div",{className:"if-ws-project-primary",children:[main,
    typeof openPages==="function"?button("Escribir páginas",()=>ctx.navigate("pages",p.id)):null].filter(Boolean)}),
   reveal,extra].filter(Boolean)});
 }
 const views={
  projects:ctx=>view(ctx,()=>projects,(p,button)=>projectCard(p,button,ctx)),
  library:ctx=>view(ctx,async()=>{
   const data=await reader.list("library",null,ctx.signal);
   return typeof openLegacy==="function"?{...data,items:[{manage:true},...data.items]}:data;
  },(w,button)=>w.manage?article("Biblioteca original",[legacy(button,"library",null,"Organizar biblioteca")]):work(w)),
  ...(typeof openPages==="function"?{pages:ctx=>createPersistentPagesView({context:ctx,openSession:openPages,contextLabel:projectLabel(ctx.projectId),ownerSignal:signal,richFactory},doc)}:{}),
  ...(projects.items.length?{
   document:ctx=>view(ctx,()=>reader.list("works",ctx.projectId,ctx.signal),work,projectLabel(ctx.projectId)),
   notebook:ctx=>view(ctx,()=>reader.list("notes",ctx.projectId,ctx.signal),note,projectLabel(ctx.projectId))
  }:{})
 };
 return createProfileWorkspaceShell({ownerUid,signal,views,projectIds:projects.items.map(p=>p.id),initialProject:projects.items[0]?.id??null,onExit:openProfileHome},doc);
}
