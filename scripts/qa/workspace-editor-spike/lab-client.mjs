import {createBlockDocument} from "../../../js/workspace/domain/block-document.js";
import {createPageTree} from "../../../js/workspace/domain/page-tree.js";
import {createLocalReferenceCatalog} from "../../../js/workspace/application/local-reference-catalog.js";
import {createTiptapEditorUI} from "./editor-ui.mjs";
import {populateFixture} from "./fixture.mjs";
const scope={scopeKind:"project",projectId:"spike-project"};
const model=populateFixture(createBlockDocument({pageId:"spike-page",scope}));
const pages=createPageTree();pages.create({id:"spike-page",title:"Documento sintético"});pages.create({id:"another-page",title:"Página vinculada"});
const fixture={synthetic:true,sources:[{id:"fake-work",scopeKind:"library",title:"Obra ficticia",text:"Fuente de laboratorio"}],notes:[{id:"fake-note",projectId:scope.projectId,title:"Nota ficticia",text:"Nota de laboratorio",revision:2,citations:[{id:"fake-citation",synthetic:true,literal:"Cita ficticia inmutable.",sourceRef:{kind:"workLibrary",scopeKind:"library",id:"fake-work"},edition:{title:"Edición ficticia"},locator:{kind:"page",value:"7"}}]}]};
const references=createLocalReferenceCatalog({scope,pages,fixture,pageId:model.pageId});
let sequence=0;
const root=document.getElementById("spike"),consult=document.getElementById("consult");
const ui=createTiptapEditorUI({model,allocateId:()=>"spike-new-"+(++sequence),references,onOpenReference:ref=>{
  const item=references.resolve(ref);consult.textContent=item?[item.title,item.text].filter(Boolean).join(" · "):"Origen no disponible";
}});
root.append(ui.element);ui.mount();
document.getElementById("theme").addEventListener("change",e=>root.dataset.profileShell=e.target.value);
document.getElementById("light").addEventListener("change",e=>root.dataset.theme=e.target.value);
window.addEventListener("pagehide",()=>ui.destroy(),{once:true});
