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
const uid="reading-lab",scope={scopeKind:"project",projectId:"reading-project"};
const works=[
 {id:"primary",title:"Ontología ficticia",type:"book",year:1900,publisher:"Editorial registrada QA",authors:[{name:"Autor QA",sourceName:"QA, Autor"}]},
 {id:"secondary",title:"Comentario crítico ficticio",type:"book",authors:[{name:"Autora QA",sourceName:"QA, Autora"}]},
 {id:"unknown",title:"Fenomenología ficticia",type:"book"}
];
const historicalNote={id:"historical-note",...newResearchNote(works[0],{type:"quote",body:"Fragmento histórico QA reservado.",locator:{type:"page",value:"12"},edition:{year:1980,publisher:"Editorial histórica QA"},bibliography:{kind:"book",title:"Edición histórica ficticia",authors:"QA, A."}})};
const snapshot={synthetic:true,uid,projectId:scope.projectId,library:works,works,notes:[historicalNote],bibliographies:[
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
 if(host.state||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending){feedback.textContent="Cierre la consulta o termine la formulación actual.";return;}
 if(!ui.canSuspend())return;
 const saved=ui.captureConsultationSelection(),node=createReadingBibliographyArticle(row);
 host.measure(host.element.getBoundingClientRect().width);
 if(host.open({id:"reading-bibliography",title:"Consulta bibliográfica",node,opener,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"inline"})){opened={node,saved,opener};feedback.textContent="";}
 else{node.replaceChildren();feedback.textContent="No se pudo abrir la consulta.";}
}});
const exportButton=createButton({label:"Preparar bibliografía",variant:"secondary",onPress(){
 if(host.state||protocolView?.hasPending||conceptView?.hasPending||argumentView?.hasPending||!ui.canSuspend()){feedback.textContent="Cierre la consulta o termine la edición actual.";return;}
 const saved=ui.captureConsultationSelection(),panel=createReadingExportView({bibliography,documents:[model]});
 host.measure(host.element.getBoundingClientRect().width);
 if(host.open({id:"reading-export",title:"Revisión bibliográfica",node:panel.element,opener:exportButton.element,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"inline"})){
  opened={node:panel.element,saved,opener:exportButton.element,dispose:()=>panel.destroy()};
  feedback.textContent="";panel.focus();
 }else panel.destroy();
}});
life.addCleanup(()=>exportButton.destroy());
const includeArguments=new URLSearchParams(location.search).get("arguments")==="1";
const includeConcepts=includeArguments||new URLSearchParams(location.search).get("concepts")==="1";
const includeProtocol=includeConcepts||new URLSearchParams(location.search).get("protocol")==="1";
let project=includeProtocol?{uid,id:scope.projectId,synthetic:true,researchQuestion:"¿Qué significa comprender una obra filosófica?"}:null;
const protocol=includeProtocol?createSyntheticResearchProtocol({uid,scope,project}):null;
const protocolView=protocol?createResearchProtocolView({protocol,readProject:()=>project,canEdit:()=>!host.state&&!conceptView?.hasPending&&!argumentView?.hasPending&&ui.canSuspend()}):null;
const register=includeConcepts?createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection:()=>projection}):null;
const conceptView=register?createConceptProblemView({register,readProjection:()=>projection,readProject:()=>project,allocateId:()=>"academic-"+(++sequence),canEdit:()=>!host.state&&!protocolView?.hasPending&&!argumentView?.hasPending&&ui.canSuspend(),onChange:()=>argumentView?.refresh({keepRevision:true})}):null;
const argumentRegister=includeArguments?createSyntheticArgumentRegister({uid,scope,concepts:register,readProjection:()=>projection}):null;
const argumentView=argumentRegister?createArgumentView({register:argumentRegister,concepts:register,readProjection:()=>projection,allocateId:()=>"academic-"+(++sequence),canEdit:()=>!host.state&&!protocolView?.hasPending&&!conceptView?.hasPending&&ui.canSuspend()}):null;
const questionChange=protocolView?createButton({label:"Simular cambio de pregunta del proyecto",variant:"ghost",onPress(){
 project={...project,researchQuestion:"¿Cómo cambia la comprensión de una obra?"};protocolView.refreshQuestion();conceptView?.refresh({keepRevision:true});
}}):null;
if(questionChange)life.addCleanup(()=>questionChange.destroy());
main.append(exportButton.element,view.element,inlineSlot,ui.element,...(protocolView?[questionChange.element,protocolView.element]:[]),...(conceptView?[conceptView.element]:[]),...(argumentView?[argumentView.element]:[]));
const host=createPresentationHost({main,inlineSlot,coordinator:createOverlayCoordinator(),fallbackFocus:feedback,canLeaveMain:()=>ui.canSuspend(),onState(state){
 if(!state&&opened){const previous=opened;opened=null;previous.dispose?.();previous.node.replaceChildren();if(document.activeElement===previous.opener)ui.restoreConsultationSelection(previous.saved);}
}});
function destroy(){
 try{life.dispose();}finally{try{try{try{try{argumentView?.destroy();}finally{argumentRegister?.close();}}finally{try{conceptView?.destroy();}finally{register?.close();}}}finally{try{protocolView?.destroy();}finally{protocol?.close();project=null;}}}finally{try{view.destroy();}finally{try{ui.destroy();}finally{try{try{opened?.dispose?.();opened?.node.replaceChildren();}finally{opened=null;host.destroy();}}finally{plan.close();bibliography.close();}}}}}
}
root.append(host.element);
try{if(!ui.mount()||!host.mount())throw Error("Reading lab mount unavailable");}catch(error){destroy();throw error;}
life.listen(document.getElementById("theme"),"change",e=>root.dataset.profileShell=e.target.value);
life.listen(document.getElementById("light"),"change",e=>root.dataset.theme=e.target.value);
// A restored back/forward cache would otherwise show a destroyed editor.
window.addEventListener("pageshow",event=>{if(event.persisted)location.reload();});
life.listen(window,"pagehide",destroy,{once:true});
