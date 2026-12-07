import {createPresentationHost} from "../../../js/shared/ui/presentation-host.js";
import {createOverlayCoordinator} from "../../../js/shared/ui/overlay.js";
import {createNotebookConsultation} from "../../../js/workspace/application/notebook-consultation.js";
import {createNotebookConsultationView} from "../../../js/workspace/components/notebook-consultation-view.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
import {createUnifiedReferenceCatalog} from "../../../js/workspace/application/unified-reference-catalog.js";
import {createNotebookProjection} from "../../../js/workspace/application/notebook-projection.js";
import {createBlockDocument,createLocalNotebookBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createPageTree} from "../../../js/workspace/domain/page-tree.js";
import {createLocalReferenceCatalog} from "../../../js/workspace/application/local-reference-catalog.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";
import {populateFixture,populatePerformanceFixture} from "./fixture.mjs";
const scope={scopeKind:"project",projectId:"spike-project"};
const populate=document.documentElement.dataset.performance==="true"?populatePerformanceFixture:populateFixture;
const notebookMode=document.documentElement.dataset.notebook==="true";
const uid="notebook-lab";
const model=populate(notebookMode?createLocalNotebookBlockDocument({uid,pageId:"spike-page",scope}):createBlockDocument({pageId:"spike-page",scope}));
const work={id:"notebook-work",title:"Obra histórica ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book",publisher:"Editorial registrada"};
const note={id:"notebook-quote",...newResearchNote(work,{type:"quote",body:"λόγος — cita histórica ficticia.",locator:{type:"page",value:"12–13"},edition:{label:"Segunda edición",year:2020,originalYear:1900,translator:"Traductor ficticio",publisher:"Editorial consultada"},bibliography:{kind:"book",title:"Obra consultada ficticia",authors:"Ficticio, A.",publisher:"Editorial consultada"}})};
// Notebook-only synthetic inventory makes the real pagination controls reachable.
const extraWorks=Array.from({length:25},(_,i)=>({id:"fixture-work-"+(i+1),title:"Lectura de paginación "+String(i+1).padStart(2,"0"),authors:[{name:"Autor de prueba"}],year:2000+i}));
const notebookCitation=notebookMode?{noteRef:{kind:"note",...scope,id:note.id},read:()=>createNotebookProjection({uid,scope,snapshot:{synthetic:true,uid,projectId:scope.projectId,library:[work,...extraWorks],works:[work],notes:[note]}})}:null;
const pages=createPageTree();pages.create({id:"spike-page",title:"Documento sintético"});pages.create({id:"another-page",title:"Página vinculada"});
const fixture={synthetic:true,sources:[{id:"fake-work",scopeKind:"library",title:"Obra ficticia",text:"Fuente de laboratorio"}],notes:[{id:"fake-note",projectId:scope.projectId,title:"Nota ficticia",text:"Nota de laboratorio",revision:2,citations:[{id:"fake-citation",synthetic:true,literal:"Cita ficticia inmutable.",sourceRef:{kind:"workLibrary",scopeKind:"library",id:"fake-work"},edition:{title:"Edición ficticia"},locator:{kind:"page",value:"7"}}]}]};
const legacyReferences=createLocalReferenceCatalog({scope,pages,fixture,pageId:model.pageId});
const unifiedCatalog=notebookMode?createUnifiedReferenceCatalog({uid,scope,pageId:model.pageId,pages,readProjection:notebookCitation.read}):null;
// Existing V1 fixture references keep their original resolver. New notebook
// references resolve solely by typed identity in the refreshed projection.
const legacyRef=ref=>ref?.kind==="page"||ref?.kind==="workLibrary"&&ref.id==="fake-work"||ref?.kind==="note"&&ref.id==="fake-note";
const references=notebookMode?{
 resolve(ref){return legacyRef(ref)?legacyReferences.resolve(ref):notebookCitation.read().resolve(ref);},
 describe(block){const ref=block.type==="citationRef"?block.payload.sourceRef:block.payload.ref;
  if(legacyRef(ref))return legacyReferences.describe(block);
  const item=this.resolve(ref);return {ref,item,title:item?.title?.trim()||item?.source?.title||"Referencia no disponible",available:!!item,synthetic:true};
 }
}:legacyReferences;
let sequence=0;
const root=document.getElementById("spike"),consult=document.getElementById("consult");
const consultation=notebookMode?createNotebookConsultation({uid,model,pages,readProjection:notebookCitation.read}):null;
let host=null,opened=null;
function openConsultation(blockId,opener){
  if(!host||!ui.canSuspend())return;
  if(host.state){consult.textContent="Cierre la consulta actual antes de abrir otra.";return;}
  try{
    const item=consultation.describe(blockId),node=createNotebookConsultationView(item);
    host.measure(host.element.getBoundingClientRect().width);
    const saved=ui.captureConsultationSelection();
    if(host.open({...item,node,opener})){opened={saved,opener};consult.textContent="";}
    else consult.textContent="No se pudo abrir la consulta.";
  }catch(error){consult.textContent=error.message;}
}
const ui=createTiptapEditorUI({model,notebookCitation,unifiedCatalog,onConsultBlock:notebookMode?openConsultation:null,allocateId:()=>"spike-new-"+(++sequence),references,onOpenReference:ref=>{
  const item=references.resolve(ref);consult.textContent=item?[item.title?.trim()||item.source?.title,item.text??item.body].filter(Boolean).join(" · "):"Origen no disponible";
}});
if(notebookMode){
  const main=document.createElement("div"),inlineSlot=document.createElement("div");
  main.className="if-ws-notebook-main";inlineSlot.className="if-ws-inline";
  main.append(ui.element,inlineSlot);
  host=createPresentationHost({main,inlineSlot,coordinator:createOverlayCoordinator(),fallbackFocus:consult,canLeaveMain:()=>ui.canSuspend(),onState:state=>{
    if(!state&&opened){
      const {saved,opener}=opened;opened=null;
      // Host restores the opener first. Resume only if the text selection
      // and canonical document are still current; otherwise keep that focus.
      if(document.activeElement===opener)ui.restoreConsultationSelection(saved);
    }
  }});
  consult.tabIndex=-1;root.append(host.element);ui.mount();host.mount();
}else{root.append(ui.element);ui.mount();}
document.getElementById("theme").addEventListener("change",e=>root.dataset.profileShell=e.target.value);
document.getElementById("light").addEventListener("change",e=>root.dataset.theme=e.target.value);
window.addEventListener("pagehide",()=>{try{ui.destroy();}finally{host?.destroy();opened=null;}},{once:true});
