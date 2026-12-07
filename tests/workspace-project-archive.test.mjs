import test from "node:test";
import assert from "node:assert/strict";
import {captureProjectArchive,decodeProjectArchive} from "../js/workspace/application/project-archive.js";
import {encodeWorkspaceBackup} from "../js/workspace/application/workspace-backup.js";
import {createMemoryWorkspaceRepository} from "../js/workspace/application/memory-workspace-repository.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {createSyntheticResearchProtocol} from "../js/workspace/domain/research-protocol.js";
import {createSyntheticConceptProblemRegister} from "../js/workspace/application/concept-problem-register.js";
import {createSyntheticArgumentRegister} from "../js/workspace/application/argument-register.js";
import {createSyntheticAtlasBoard} from "../js/workspace/application/atlas-board-projection.js";
import {createSyntheticReadingPlan} from "../js/workspace/application/reading-plan.js";
import {createSyntheticReadingBibliography} from "../js/workspace/application/reading-bibliography.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {relationId} from "../js/research-notes-atlas-model.js";
const uid="synthetic-owner-QA",scope={scopeKind:"project",projectId:"p"},project={uid,id:"p",synthetic:true,researchQuestion:"Pregunta QA"};
const ref=(kind,id)=>({kind,...scope,id}),libraryRef={kind:"workLibrary",scopeKind:"library",id:"selected"};
function fixture(){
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
const edit=(text,fn)=>{const d=JSON.parse(text);fn(d);return JSON.stringify(d);};
test("nested workspace stays canonical and preserves citation; excludes account identity and unreferenced library",()=>{
 const f=fixture(),{text,summary}=f.capture(),{data}=decodeProjectArchive(text);
 assert.deepEqual(data.workspace,JSON.parse(f.workspaceText));assert.equal(data.workspace.confirmed.documents[0].blocks[0].payload.literal,"Cita QA");
 assert.equal(summary.restorable,false);assert.equal(summary.workspaceSchemaRestorable,true);
 assert.equal(data.notebook.library.length,0);assert.ok(!text.includes(uid));assert.ok(!text.includes("No exportar esta obra QA"));
});
test("historical typed sources select only referenced library, including earlier revisions",()=>{
 const f=fixture(),row=f.concepts.create("concept","c",{label:"Concepto QA",language:null,tags:[],definitions:[{id:"d",kind:"authorDefinition",text:"Definición QA",attribution:"Autor QA",sourceRef:libraryRef,locator:null}]});
 f.concepts.revise("concept","c",{expectedRevision:1,data:{...row.data,definitions:[]}});
 const {data}=decodeProjectArchive(f.capture().text);assert.deepEqual(data.notebook.library.map(r=>r.id),["selected"]);assert.equal(data.academic.concepts[0].revisions.length,2);
 assert.equal(data.academic.concepts[0].revisions[0].data.definitions[0].sourceRef.id,"selected");
});
test("accepted affinities and saved positions exported, not generated edges or computed layout",()=>{
 const f=fixture();f.graph.acceptSuggestion({expectedRevision:0,id:relationId("a","b")});f.graph.moveNote({expectedRevision:1,id:"a",position:{x:321,y:42}});
 const {data}=decodeProjectArchive(f.capture().text);
 assert.equal(data.graph.noteLinks[0].origin,"suggested");assert.equal(data.graph.noteLinks[0].type,"affinity");
 assert.deepEqual(data.graph.noteBoards,[{id:"a",position:{x:321,y:42}}]);assert.equal(data.graph.revision,2);assert.equal(f.snapshot.noteLinks.length,0);
});
test("question belongs to project, protocol and argument history stay intact",()=>{
 const f=fixture();f.protocol.revise({expectedRevision:0,state:{templateId:"free",fields:{problem:"Problema QA"}}});
 const pos={statement:"Posición QA",attribution:null,problemRef:null,evidenceRefs:[],links:[]};f.args.create("position","p",pos);
 f.args.create("argument","a",{...pos,kind:"objection",premises:[],conclusion:null,links:[{id:"l",predicate:"objects_to",to:ref("position","p"),evidenceRefs:[]}]});
 const {data}=decodeProjectArchive(f.capture().text);assert.equal(data.project.researchQuestion,"Pregunta QA");assert.equal(data.academic.protocol.length,2);
 assert.equal(data.academic.arguments.find(r=>r.kind==="argument").revisions[0].data.links[0].predicate,"objects_to");
 assert.equal(Object.hasOwn(data.academic.protocol[0].state,"researchQuestion"),false);
});
test("reading metadata stays local and does not claim consulted edition or production authority",()=>{
 const f=fixture();f.readingPlan.update(ref("workProject","w"),{expectedRevision:0,state:{role:"primary",status:"reading",currentPage:12,totalPages:null}});
 const {data}=decodeProjectArchive(f.capture().text);assert.deepEqual(data.notebook.readings,[{id:"w",revision:1,state:{role:"primary",status:"reading",currentPage:12,totalPages:null}}]);
});
test("cross-scope capture and closed graph fail without changing source",()=>{
 const f=fixture();assert.throws(()=>captureProjectArchive({...f,scope:{scopeKind:"project",projectId:"other"}}),{code:"READ_ONLY"});
 f.graph.close();assert.throws(f.capture,{code:"SESSION_ENDED"});
});
test("reject corrupt envelope, graph identity, orphan position and duplicate note",()=>{
 const t=fixture().capture().text;
 for(const mutate of [d=>d.schemaVersion=9,d=>d.scope.projectId="other",d=>d.notebook.notes.push(d.notebook.notes[0]),d=>d.graph.noteBoards[0].id="missing",d=>d.academic.protocol[0].revision=2,d=>d.workspace.confirmed.documents[0].blocks[0].payload.sourceRef.projectId="other"])
  assert.throws(()=>decodeProjectArchive(edit(t,mutate)));
 assert.throws(()=>decodeProjectArchive(t.replace('"project": {','"project": {"__proto__": {},')));
});
test("inspection is immutable and explicitly not a restore authorization",()=>{
 const b=decodeProjectArchive(fixture().capture().text);assert.ok(Object.isFrozen(b.data.notebook.notes[0].source));assert.equal(b.summary.requiresImportValidation,true);assert.equal(b.summary.restorable,false);
});
