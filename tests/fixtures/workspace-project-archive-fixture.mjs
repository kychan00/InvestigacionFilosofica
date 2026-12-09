import {captureProjectArchive,decodeProjectArchive} from "../../js/workspace/application/project-archive.js";
import {encodeWorkspaceBackup} from "../../js/workspace/application/workspace-backup.js";
import {createMemoryWorkspaceRepository} from "../../js/workspace/application/memory-workspace-repository.js";
import {createNotebookProjection} from "../../js/workspace/application/notebook-projection.js";
import {createSyntheticResearchProtocol} from "../../js/workspace/domain/research-protocol.js";
import {createSyntheticConceptProblemRegister} from "../../js/workspace/application/concept-problem-register.js";
import {createSyntheticArgumentRegister} from "../../js/workspace/application/argument-register.js";
import {createSyntheticAtlasBoard} from "../../js/workspace/application/atlas-board-projection.js";
import {createSyntheticReadingPlan} from "../../js/workspace/application/reading-plan.js";
import {createSyntheticReadingBibliography} from "../../js/workspace/application/reading-bibliography.js";
import {newResearchNote} from "../../js/research-notes-model.js";
import {relationId} from "../../js/research-notes-atlas-model.js";
const uid="synthetic-owner-QA",scope={scopeKind:"project",projectId:"p"},project={uid,id:"p",synthetic:true,researchQuestion:"Pregunta QA"};
const ref=(kind,id)=>({kind,...scope,id}),libraryRef={kind:"workLibrary",scopeKind:"library",id:"selected"};
export function createProjectArchiveFixture(){
 const work={id:"w",title:"Obra ficticia",type:"book",year:2020,authors:[{name:"Autor QA"}]};
 const note=id=>({id,...newResearchNote(work,{type:"idea",title:"Nota "+id,body:"dialéctica autonomía estética negatividad"})});
 const snapshot={uid,synthetic:true,projectId:"p",library:[{...work,id:"selected"},{...work,id:"unrelated",title:"No exportar esta obra QA"}],works:[work],notes:[note("a"),note("b")],noteLinks:[],noteBoards:new Map([["a",{x:10,y:20}]]),bibliographies:[]};
 const p=createNotebookProjection({uid,scope,snapshot}),readProjection=()=>p;
 const protocol=createSyntheticResearchProtocol({uid,scope,project}),concepts=createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection});
 const args=createSyntheticArgumentRegister({uid,scope,concepts,readProjection});
 const graph=createSyntheticAtlasBoard({uid,scope,snapshot,readProjection,concepts,arguments:args});
 const readingPlan=createSyntheticReadingPlan({uid,scope,projection:p}),bibliography=createSyntheticReadingBibliography({uid,scope,snapshot});
 const repo=createMemoryWorkspaceRepository({synthetic:true,roots:[{uid,scope,status:"active",workspaceVersion:1,pages:[{id:"page",title:"Escrito QA",parentPageId:null,rank:1024,revision:1,status:"active"}],blocks:[{id:"citation",pageId:"page",rank:1024,revision:1,status:"active",schemaVersion:1,type:"citationRef",typeVersion:1,payload:{literal:"Cita QA",sourceRef:ref("workProject","w"),edition:{title:"Edición QA",author:"Autor QA",year:"2020"},locator:{kind:"page",value:"12"}}}]}],clock:()=>10});
 const session=repo.connect({uid,emailVerified:true},scope);
 const workspaceText=encodeWorkspaceBackup({scope,confirmed:session.readBackup()});
 const options={uid,scope,project,snapshot,readProjection,workspaceText,protocol,concepts,arguments:args,readingPlan,bibliography,graph};
 return {...options,args,capture:()=>captureProjectArchive(options),session};
}
