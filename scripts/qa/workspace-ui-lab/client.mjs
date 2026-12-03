import { createElement as el } from "/js/shared/dom/elements.js";
import { createScopeLifecycle } from "/js/shared/lifecycle/scope.js";
import { createButton, createIconButton } from "/js/shared/ui/button.js";
import { createCard, createPanel } from "/js/shared/ui/panel.js";
import { createField, createSearchField } from "/js/shared/ui/field.js";
import { createStateView } from "/js/shared/ui/state-view.js";
import { createOverlayCoordinator } from "/js/shared/ui/overlay.js";
import { createConfirmDialog } from "/js/shared/ui/dialog.js";
import { createPresentationHost } from "/js/shared/ui/presentation-host.js";
import { createPresentationRequests } from "/js/workspace/application/presentation-requests.js";

const root=document.getElementById("lab"), controls=document.getElementById("lab-controls");
const stage=document.getElementById("lab-stage"), results=document.getElementById("lab-results");
const life=createScopeLifecycle(), coordinator=createOverlayCoordinator();
const own = component => { life.addCleanup(()=>component.destroy()); return component; };
const report = message => { results.textContent=message; };
const button=(label,onPress,variant="secondary")=>own(createButton({label,onPress,variant})).element;
function group(label, options, selected, callback) {
  const select=el("select",{className:"if-ui-input",attrs:{"aria-label":label},children:options.map(([value,text])=>el("option",{text,attrs:{value}}))});
  select.value=selected;life.listen(select,"change",()=>callback(select.value));
  return el("label",{className:"lab-control",children:[label,select]});
}
const toolbar=el("div",{className:"lab-toolbar",children:[
  group("Apariencia",[["default","Predeterminado"],["territory","Territorio"],["marginalia","Marginalia"],["observatory","Observatorio"]],"marginalia",value=>root.dataset.profileShell=value),
  group("Luminosidad",[["light","Claro"],["dark","Oscuro"]],"light",value=>document.documentElement.dataset.theme=value),
  group("Ancho máximo",[["320","320 px"],["390","390 px"],["768","768 px"],["1024","1024 px"],["1440","1440 px"],["auto","Disponible"]],"auto",value=>{stage.style.maxWidth=value==="auto"?"100%":value+"px";measure();})
]});
controls.appendChild(toolbar);

const draft=el("textarea",{className:"lab-draft",attrs:{"aria-label":"Borrador sintético",rows:5}});
draft.value="Una reflexión de prueba. Escriba aquí y consulte una fuente sin perder el texto.";
const inlineSlot=el("div",{className:"lab-inline"});
const indicator=el("p",{className:"lab-meta",attrs:{role:"status"}});
const main=el("main",{className:"lab-main",children:[el("p",{className:"lab-meta",text:"PROYECTO FICTICIO · Arte y sociedad"}),el("h2",{text:"Borrador de investigación"}),draft]});
const host=own(createPresentationHost({main,inlineSlot:main.appendChild(inlineSlot),coordinator,fallbackFocus:draft,onState:s=>{
  indicator.textContent=s?"Solicitado: "+s.requestedMode+" · efectivo: "+s.effectiveMode:"Sin consulta activa";
}}));
function measure(){host.measure(host.element.getBoundingClientRect().width);}
stage.appendChild(host.element);host.mount();measure();
controls.appendChild(indicator);
function makeSource(ref,opener) {
  const note=el("textarea",{className:"lab-draft",attrs:{"aria-label":"Nota sintética editable",rows:4}});
  note.value="Nota de laboratorio: distinguir la fuente de la interpretación propia.";
  const guard=el("input",{attrs:{type:"checkbox"}});
  const node=el("article",{children:[el("p",{text:"Fuente ficticia · edición de prueba · p. 12"}),note,
    el("label",{className:"lab-toggle",children:[guard,"Bloquear cambio y cierre (simula edición pendiente)"]})]});
  return {id:ref,title:"Ficha de consulta",node,opener,supportedModes:["inline","side","modal","full"],defaultMode:"side",canSuspend:()=>!guard.checked};
}
const requests=own(createPresentationRequests({host,load:async(ref)=>{
  if(ref==="failure")throw new Error("Fallo sintético");
  // Intentionally ignores abort, to exercise stale-result prevention.
  await new Promise(resolve=>setTimeout(resolve,ref==="slow"?350:15));
  return makeSource(ref,draft);
},onError:()=>report("Fallo simulado: la mesa sigue disponible. Puede reintentar.")}));
function openSource(mode,ref="source") {
  if(host.state){report("Cierre la consulta actual primero.");return;}
  requests.cancel();
  host.open(makeSource(ref,draft),mode);
}
const actions=el("div",{className:"lab-actions",children:[
  ...[["inline","Aquí mismo"],["side","Panel derecho"],["modal","Modal"],["full","Página completa"]].map(([mode,label])=>button(label,()=>openSource(mode))),
  button("Consulta tardía",()=>{if(!host.state){void requests.requestOpen("slow","inline");void requests.requestOpen("latest","inline");}}),
  button("Simular error",()=>{if(!host.state)void requests.requestOpen("failure","inline");})
]});
main.insertBefore(actions,inlineSlot);

const search=own(createSearchField({id:"lab-search",label:"Buscar en las notas",placeholder:"Concepto, autor...",onChange:v=>report("Filtro sintético: "+v.length+" caracteres")}));
const field=own(createField({id:"lab-title",label:"Título",value:"Una página",help:"Ejemplo de campo con etiqueta"}));
const state=own(createStateView({state:"empty"}));
const specimens=el("div",{className:"lab-specimens",children:[search.element,field.element,state.element,
  el("div",{className:"lab-actions",children:[
    button("Cargando",()=>state.update({state:"loading"})),
    button("Vacío",()=>state.update({state:"empty"})),
    button("Error",()=>state.update({state:"error",onRetry:()=>state.update({state:"empty"})})),
    button("Sin conexión",()=>state.update({state:"offline",onRetry:()=>state.update({state:"empty"})})),
    button("Validar campo",()=>field.update({error:"Ejemplo de validación"})),
    button("Limpiar error",()=>field.update({error:""})),
    own(createIconButton({icon:"✦",label:"Acción de ejemplo",onPress:()=>report("Acción ejecutada en el laboratorio.")})).element
  ]})
]});
const card=own(createCard({title:"Primitivas reutilizables",subtitle:"Mismos componentes para todas las apariencias.",content:specimens}));
const panel=own(createPanel({title:"Confirmaciones y estabilidad",content:el("p",{text:"Las pruebas no escriben datos. Una confirmación simulada no elimina nada."})}));
root.appendChild(card.element);root.appendChild(panel.element);
const confirm=own(createConfirmDialog({coordinator,title:"Confirmar operación ficticia",description:"No se eliminará información.",dangerous:true,onConfirm:()=>{
  confirm.close("synthetic-confirm");report("Confirmación sintética completada.");
}}));
root.appendChild(confirm.element);
panel.body.appendChild(button("Abrir confirmación",()=>{if(!confirm.open())report("Ya hay una ventana activa.");},"danger"));

function runChecks(){
  if(host.state||coordinator.busy){report("Cierre las consultas antes de ejecutar las pruebas.");return;}
  requests.cancel();
  const before=draft.value, candidate=makeSource("check",draft);
  const original=candidate.node.querySelector("textarea"), noteValue=original.value;
  let passed=0;
  const check=(ok,label)=>{if(!ok)throw new Error(label);passed++;};
  try{
    check(host.open(candidate,"inline"),"apertura inicial");
    for(let i=0;i<50;i++){
      check(host.changeMode("modal")&&coordinator.busy,"apertura modal "+i);
      check(host.changeMode("inline")&&!coordinator.busy,"retorno en línea "+i);
      check(original.isConnected&&original.value===noteValue&&draft.value===before,"continuidad "+i);
    }
    check(host.changeMode("full"),"página completa");
    check(host.requestClose(),"cierre");
    check(!coordinator.busy&&!original.isConnected,"limpieza");
    check(document.documentElement.scrollWidth<=document.documentElement.clientWidth+1,"desbordamiento global");
    report("Comprobaciones sintéticas: "+passed+" correctas. No sustituyen pruebas de navegador completas ni medición de memoria.");
  }catch(error){host.requestClose();report("Comprobación fallida: "+error.message);}
}
panel.body.appendChild(button("Ejecutar 50 ciclos",runChecks,"primary"));
life.listen(window,"pagehide",()=>{try{life.dispose();}catch{/* lab teardown */}},{once:true});
report("Laboratorio listo. Sin persistencia; texto exclusivamente sintético.");
