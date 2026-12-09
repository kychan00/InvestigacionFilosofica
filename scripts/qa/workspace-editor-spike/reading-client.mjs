import {createPresentationHost} from "../../../js/shared/ui/presentation-host.js";
import {createOverlayCoordinator} from "../../../js/shared/ui/overlay.js";
import {createScopeLifecycle} from "../../../js/shared/lifecycle/scope.js";
import {createNotebookProjection} from "../../../js/workspace/application/notebook-projection.js";
import {createSyntheticReadingPlan} from "../../../js/workspace/application/reading-plan.js";
import {createSyntheticReadingBibliography} from "../../../js/workspace/application/reading-bibliography.js";
import {createReadingView,createReadingBibliographyArticle} from "../../../js/workspace/components/reading-view.js";
import {createLocalNotebookBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createReadingExportView} from "../../../js/workspace/components/reading-export-view.js";
import {createButton} from "../../../js/shared/ui/button.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
import {prepareNotebookCitation,confirmNotebookCitationBlock} from "../../../js/workspace/application/notebook-citation-capture.js";
import {normalizeWorkBibliography} from "../../../js/research-work-bibliography.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";
import {createSyntheticResearchProtocol} from "../../../js/workspace/domain/research-protocol.js";
import {createResearchProtocolView} from "../../../js/workspace/components/research-protocol-view.js";
import {createSyntheticConceptProblemRegister} from "../../../js/workspace/application/concept-problem-register.js";
import {createConceptProblemView} from "../../../js/workspace/components/concept-problem-view.js";
import {createSyntheticArgumentRegister} from "../../../js/workspace/application/argument-register.js";
import {createArgumentView} from "../../../js/workspace/components/argument-view.js";
import {createSyntheticAtlasBoard} from "../../../js/workspace/application/atlas-board-projection.js";
import {createAtlasBoardView} from "../../../js/workspace/components/atlas-board-view.js";
import {createNotebookConsultationView} from "../../../js/workspace/components/notebook-consultation-view.js";
import {describeSyntheticNotebookReference} from "../../../js/workspace/application/notebook-consultation.js";
import {clearRetiredReadingContent as scrub} from "../../../js/workspace/components/reading-private-dom.js";
import {createProjectWritingView} from "../../../js/workspace/components/project-writing-view.js";
import {captureProjectArchive} from "../../../js/workspace/application/project-archive.js";
import {encodeWorkspaceBackup} from "../../../js/workspace/application/workspace-backup.js";
import {createPageTree} from "../../../js/workspace/domain/page-tree.js";
import {createSyntheticResearchOrganization} from "../../../js/workspace/application/research-organization.js";
import {createResearchOrganizationView} from "../../../js/workspace/components/research-organization-view.js";
const includeOrganization=new URLSearchParams(location.search).get("organization")==="1";
const includeWriting=includeOrganization||new URLSearchParams(location.search).get("writing")==="1";
const includeAtlas=includeWriting||new URLSearchParams(location.search).get("atlas")==="1";
const uid="reading-lab",scope={scopeKind:"project",projectId:"reading-project"};
const works=[
 {id:"primary",title:"Ontología ficticia",type:"book",year:1900,publisher:"Editorial registrada QA",authors:[{name:"Autor QA",sourceName:"QA, Autor"}]},
 {id:"secondary",title:"Comentario crítico ficticio",type:"book",authors:[{name:"Autora QA",sourceName:"QA, Autora"}]},
 {id:"unknown",title:"Fenomenología ficticia",type:"book"}
];
const historicalNote={id:"historical-note",...newResearchNote(works[0],{type:"quote",body:"Fragmento histórico QA reservado.",locator:{type:"page",value:"12"},edition:{year:1980,publisher:"Editorial histórica QA"},bibliography:{kind:"book",title:"Edición histórica ficticia",authors:"QA, A."}})};
const snapshot={synthetic:true,uid,projectId:scope.projectId,library:works,works,notes:[historicalNote,...(includeAtlas?[
 {id:"atlas-a",...newResearchNote(works[0],{type:"idea",title:"Autonomía QA",body:"dialéctica autonomía estética negatividad",tags:["estética"]})},
 {id:"atlas-b",...newResearchNote(works[1],{type:"reflection",title:"Afinidad QA",body:"dialéctica autonomía estética negatividad",tags:["estética"]})},
 {id:"atlas-c",...newResearchNote(works[2],{type:"question",title:"Conexión QA",body:"archivo jurídico derecho"})}
]:[])],noteLinks:[],noteBoards:new Map([["atlas-a",{x:80,y:110}]]),bibliographies:[
 {id:"primary",...normalizeWorkBibliography({edition:{year:2020,translator:"Traductora QA",publisher:"Editorial privada QA"},bibliography:{kind:"book",title:"Edición privada ficticia",authors:"QA, A."}})}
]};
const projection=createNotebookProjection({uid,scope,snapshot}),plan=createSyntheticReadingPlan({uid,scope,projection}),bibliography=createSyntheticReadingBibliography({uid,scope,snapshot});
const ref=id=>({kind:"workProject",...scope,id});
plan.update(ref("primary"),{expectedRevision:0,state:{role:"primary",status:"reading",currentPage:30,totalPages:200}});
plan.update(ref("secondary"),{expectedRevision:0,state:{role:"secondary",status:"toRead",currentPage:null,totalPages:null}});
const root=document.getElementById("spike"),feedback=document.getElementById("consult"),life=createScopeLifecycle();
feedback.tabIndex=-1;
const model=createLocalNotebookBlockDocument({uid,scope,pageId:"reading-page"});model.insert({id:"draft",type:"paragraph",payload:{content:[{text:"Borrador ficticio de investigación."}]}});
const historicalReview=prepareNotebookCitation({projection,noteRef:{kind:"note",...scope,id:historicalNote.id}});
model.insertNotebookCitation({id:"historical-citation",descriptor:confirmNotebookCitationBlock({projection,review:historicalReview,confirmed:true}),identity:projection.identity});
let sequence=0,opened=null;
const ui=createTiptapEditorUI({model,allocateId:()=>"reading-new-"+(++sequence)});
const main=document.createElement("div"),inlineSlot=document.createElement("div");main.className="if-ws-reading-main";
const view=createReadingView({plan,bibliography,onConsult(row,opener){
 if(host.state||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending||atlasView?.hasPending){feedback.textContent="Cierre la consulta o termine la formulación actual.";return;}
 if(!ui.canSuspend())return;
 const saved=ui.captureConsultationSelection(),node=createReadingBibliographyArticle(row);
 host.measure(host.element.getBoundingClientRect().width);
 if(host.open({id:"reading-bibliography",title:"Consulta bibliográfica",node,opener,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"inline"})){opened={node,saved,opener};feedback.textContent="";}
 else{node.replaceChildren();feedback.textContent="No se pudo abrir la consulta.";}
}});
const exportButton=createButton({label:"Preparar bibliografía",variant:"secondary",onPress(){
 if(host.state||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending||atlasView?.hasPending||!ui.canSuspend()){feedback.textContent="Cierre la consulta o termine la edición actual.";return;}
 const saved=ui.captureConsultationSelection(),panel=createReadingExportView({bibliography,documents:[model]});
 host.measure(host.element.getBoundingClientRect().width);
 if(host.open({id:"reading-export",title:"Revisión bibliográfica",node:panel.element,opener:exportButton.element,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"inline"})){
  opened={node:panel.element,saved,opener:exportButton.element,dispose:()=>panel.destroy()};
  feedback.textContent="";panel.focus();
 }else panel.destroy();
}});
life.addCleanup(()=>exportButton.destroy());
const includeArguments=includeAtlas||new URLSearchParams(location.search).get("arguments")==="1";
const includeConcepts=includeArguments||new URLSearchParams(location.search).get("concepts")==="1";
const includeProtocol=includeConcepts||new URLSearchParams(location.search).get("protocol")==="1";
let project=includeProtocol?{uid,id:scope.projectId,synthetic:true,researchQuestion:"¿Qué significa comprender una obra filosófica?"}:null;
const protocol=includeProtocol?createSyntheticResearchProtocol({uid,scope,project}):null;
const protocolView=protocol?createResearchProtocolView({protocol,readProject:()=>project,canEdit:()=>!host.state&&!conceptView?.hasPending&&!argumentView?.hasPending&&!atlasView?.hasPending&&ui.canSuspend()}):null;
const register=includeConcepts?createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection:()=>projection}):null;
const conceptView=register?createConceptProblemView({register,readProjection:()=>projection,readProject:()=>project,allocateId:()=>"academic-"+(++sequence),canEdit:()=>!host.state&&!protocolView?.hasPending&&!argumentView?.hasPending&&!atlasView?.hasPending&&ui.canSuspend(),onChange:()=>{argumentView?.refresh({keepRevision:true});atlasView?.refresh();}}):null;
const argumentRegister=includeArguments?createSyntheticArgumentRegister({uid,scope,concepts:register,readProjection:()=>projection}):null;
const argumentView=argumentRegister?createArgumentView({register:argumentRegister,concepts:register,readProjection:()=>projection,allocateId:()=>"academic-"+(++sequence),canEdit:()=>!host.state&&!protocolView?.hasPending&&!conceptView?.hasPending&&!atlasView?.hasPending&&ui.canSuspend(),onChange:()=>atlasView?.refresh()}):null;
const atlasGraph=includeAtlas?createSyntheticAtlasBoard({uid,scope,snapshot,readProjection:()=>projection,concepts:register,arguments:argumentRegister}):null;
function atlasConsult(ref,opener){
 if(host.state||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending||atlasView?.hasPending||!ui.canSuspend())return;
 let item;
 const details=[],add=(label,value)=>{if(value!=null&&String(value).trim())details.push({label,value:String(value)});};
 const sourceLabel=r=>{const x=projection.resolve(r);return x?.title||x?.source?.title||"Referencia no disponible";};
 if(["note","workProject","workLibrary"].includes(ref.kind))item=describeSyntheticNotebookReference({projection,ref});
 else{
  const base={readOnly:true,synthetic:true,kind:ref.kind,body:"",details,notices:[],status:"Registro académico vigente"};
  if(ref.kind==="concept"||ref.kind==="problem"){
   const d=register.describe(ref.kind,ref.id,project),r=d.record.data;
   add("Revisión",d.record.revision);
   if(ref.kind==="concept"){
    add("Idioma",r.language);add("Etiquetas",r.tags.join(" · "));
    for(const row of d.definitions){const def=row.definition;add(def.kind==="ownReflection"?"Reflexión propia":"Definición atribuida",def.text);if(def.sourceRef){add("Autoría declarada",def.attribution);add("Fuente",sourceLabel(def.sourceRef));add("Localizador",def.locator?def.locator.kind+": "+def.locator.value:"Desconocido");}}
   }else{add("Contexto",r.context);add("Estado",r.status==="active"?"Activo":"Archivado");}
   item={...base,title:ref.kind==="concept"?r.label:d.formulation??"Sin pregunta registrada"};
  }else{
   const d=argumentRegister.describe(ref.kind,ref.id),r=d.record.data;
   add("Revisión",d.record.revision);add("Atribución",r.attribution??"Formulación propia");for(const ev of r.evidenceRefs)add("Evidencia declarada",sourceLabel(ev));
   for(const [i,p] of (r.premises??[]).entries())add("Premisa "+(i+1),p.text);add("Conclusión",r.conclusion);
   item={...base,title:r.statement};
  }
 }
 const saved=ui.captureConsultationSelection(),node=createNotebookConsultationView(item);
 host.measure(host.element.getBoundingClientRect().width);
 if(host.open({id:"atlas-consult",title:"Consulta desde Atlas y Tabloide",node,opener,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"side"})){opened={node,saved,opener,dispose:()=>scrub(node)};feedback.textContent="";}
 else scrub(node);
}
const atlasView=atlasGraph?createAtlasBoardView({graph:atlasGraph,readProject:()=>project,readProjection:()=>projection,notes:snapshot.notes,canAct:()=>!host.state&&!protocolView?.hasPending&&!conceptView?.hasPending&&!argumentView?.hasPending&&ui.canSuspend(),onConsult:atlasConsult}):null;
const organization=includeOrganization?createSyntheticResearchOrganization({uid,scope}):null;
const organizationButton=organization?createButton({label:"Bitácora y tareas",variant:"secondary",onPress(){
 if(host.state||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending||atlasView?.hasPending||!ui.canSuspend())return;
 const saved=ui.captureConsultationSelection(),panel=createResearchOrganizationView({organization,allocateId:()=>"task-"+(++sequence)});
 host.measure(host.element.getBoundingClientRect().width);
 if(host.open({id:"research-organization",title:"Bitácora y tareas",node:panel.element,opener:organizationButton.element,canSuspend:()=>panel.canSuspend(),supportedModes:["inline","side","modal","full"],defaultMode:"side"})){
  opened={node:panel.element,saved,opener:organizationButton.element,dispose:()=>panel.destroy()};panel.focus();
 }else panel.destroy();
}}):null;
if(organizationButton)life.addCleanup(()=>organizationButton.destroy());
if(organization)life.addCleanup(()=>organization.close());
const writingButton=includeWriting?createButton({label:"Escritura y respaldo",variant:"secondary",onPress(){
 if(host.state||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending||atlasView?.hasPending||!ui.canSuspend())return;
 const saved=ui.captureConsultationSelection();
 const panel=createProjectWritingView({bibliography,documents:[model],actor:{uid,emailVerified:true},allocateId:()=>"restored-"+(++sequence),allocateProjectId:()=>"project-copy-"+(++sequence),capture(){
  if(!ui.canSuspend()||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending||atlasView?.hasPending)throw Error("Edición pendiente");
  // The lab has one local model, no persisted structural revisions or checkpoints.
  const pages=createPageTree([{id:model.pageId,title:"Escrito de investigación QA",parentPageId:null,rank:1024,status:"active",revision:1}]).snapshot();
  const workspaceText=encodeWorkspaceBackup({scope,confirmed:{treeRevision:1,pages,documents:[{pageId:model.pageId,structureRevision:1,blocks:model.snapshot()}],checkpoints:[]}});
  return captureProjectArchive({uid,scope,project,snapshot,readProjection:()=>projection,workspaceText,protocol,concepts:register,arguments:argumentRegister,readingPlan:plan,bibliography,graph:atlasGraph,organization});
 }});
 host.measure(host.element.getBoundingClientRect().width);
 if(host.open({id:"project-writing",title:"Escritura y respaldo",node:panel.element,opener:writingButton.element,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"full"})){
  opened={node:panel.element,saved,opener:writingButton.element,dispose:()=>panel.destroy()};panel.focus();
 }else panel.destroy();
}}):null;
if(writingButton)life.addCleanup(()=>writingButton.destroy());
const questionChange=protocolView?createButton({label:"Simular cambio de pregunta del proyecto",variant:"ghost",onPress(){
 if(host.state||atlasView?.hasPending||!ui.canSuspend())return;
 project={...project,researchQuestion:"¿Cómo cambia la comprensión de una obra?"};protocolView.refreshQuestion();conceptView?.refresh({keepRevision:true});atlasView?.refresh();
}}):null;
if(questionChange)life.addCleanup(()=>questionChange.destroy());
main.append(...(organizationButton?[organizationButton.element]:[]),...(writingButton?[writingButton.element]:[]),exportButton.element,view.element,inlineSlot,ui.element,...(protocolView?[questionChange.element,protocolView.element]:[]),...(conceptView?[conceptView.element]:[]),...(argumentView?[argumentView.element]:[]),...(atlasView?[atlasView.element]:[]));
const host=createPresentationHost({main,inlineSlot,coordinator:createOverlayCoordinator(),fallbackFocus:feedback,canLeaveMain:()=>ui.canSuspend(),onState(state){
 if(!state&&opened){const previous=opened;opened=null;previous.dispose?.();previous.node.replaceChildren();if(document.activeElement===previous.opener)ui.restoreConsultationSelection(previous.saved);}
}});
function destroy(){
 try{try{life.dispose();}finally{try{atlasView?.destroy();}finally{atlasGraph?.close();}}}finally{try{try{try{try{argumentView?.destroy();}finally{argumentRegister?.close();}}finally{try{conceptView?.destroy();}finally{register?.close();}}}finally{try{protocolView?.destroy();}finally{protocol?.close();project=null;}}}finally{try{view.destroy();}finally{try{ui.destroy();}finally{try{try{opened?.dispose?.();opened?.node.replaceChildren();}finally{opened=null;host.destroy();}}finally{plan.close();bibliography.close();}}}}}
}
root.append(host.element);
try{if(!ui.mount()||!host.mount())throw Error("Reading lab mount unavailable");}catch(error){destroy();throw error;}
life.listen(document.getElementById("theme"),"change",e=>root.dataset.profileShell=e.target.value);
life.listen(document.getElementById("light"),"change",e=>root.dataset.theme=e.target.value);
// A restored back/forward cache would otherwise show a destroyed editor.
window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
life.listen(window,"pagehide",destroy,{once:true});
