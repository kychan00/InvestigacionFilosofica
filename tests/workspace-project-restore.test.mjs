import test from "node:test";
import assert from "node:assert/strict";
import {prepareSyntheticProjectRestore} from "../js/workspace/application/project-restore.js";
import {encodeWorkspaceBackup} from "../js/workspace/application/workspace-backup.js";
import {captureProjectArchive,decodeProjectArchive} from "../js/workspace/application/project-archive.js";
import {createProjectArchiveFixture as fixture} from "./fixtures/workspace-project-archive-fixture.mjs";
const actor={uid:"target-owner-QA",emailVerified:true},targetScope={scopeKind:"project",projectId:"restored"};
function prepare(f,extra={}){let i=0;return prepareSyntheticProjectRestore({text:f.capture().text,actor,targetScope,allocateId:()=> "restored-"+(++i),...extra});}
const newId=(plan,kind,source)=>plan.idMap.find(r=>r.kind===kind&&r.source===source).next;
test("restore requires explicit confirmation, is one-use and source remains intact",()=>{
 const f=fixture(),before=f.capture().text,p=prepare(f);
 assert.equal(p.report.ready,true);assert.throws(()=>p.confirm());const restored=p.confirm({confirmed:true});
 assert.equal(restored.project.researchQuestion,"Pregunta QA");assert.equal(restored.session.readBackup().documents[0].blocks[0].payload.literal,"Cita QA");
 assert.equal(restored.session.readBackup().documents[0].blocks[0].payload.sourceRef.id,newId(p,"workProject","w"));
 assert.notEqual(restored.session.readBackup().pages[0].id,"page");assert.equal(f.capture().text,before);
 assert.throws(()=>p.confirm({confirmed:true}));restored.close();assert.throws(()=>restored.session.readBackup(),{code:"SESSION_ENDED"});
});
test("restores academic revisions, cycles and linked question without copying text",()=>{
 const f=fixture(),position={statement:"Posición QA",attribution:null,problemRef:null,evidenceRefs:[],links:[]},ref=(kind,id)=>({kind,...f.scope,id});
 f.concepts.create("problem","q",{formulation:null,context:null,status:"active",parentProblemId:null,questionLink:true});
 f.args.create("position","x",position);f.args.create("position","y",{...position,links:[{id:"r",predicate:"supports",to:ref("position","x"),evidenceRefs:[]}]});
 f.args.revise("position","x",{expectedRevision:1,data:{...position,links:[{id:"r",predicate:"qualifies",to:ref("position","y"),evidenceRefs:[]}]}});
 const p=prepare(f),r=p.confirm({confirmed:true}),x=newId(p,"position","x"),q=newId(p,"problem","q");
 assert.equal(r.arguments.history("position",x).length,2);assert.equal(r.arguments.relations().length,2);
 assert.equal(r.concepts.describe("problem",q,r.project).formulation,"Pregunta QA");assert.equal(r.concepts.get("problem",q).data.formulation,null);r.close();
});
test("restores accepted suggestion, note coordinates and reading revision",()=>{
 const f=fixture(),suggestion=f.graph.view(f.project).atlas.edges.find(l=>l.status==="suggested");
 f.graph.acceptSuggestion({expectedRevision:0,id:suggestion.id});f.graph.moveNote({expectedRevision:1,id:"a",position:{x:40,y:90}});
 f.readingPlan.update({kind:"workProject",...f.scope,id:"w"},{expectedRevision:0,state:{role:"primary",status:"reading",currentPage:12,totalPages:null}});
 const p=prepare(f),r=p.confirm({confirmed:true}),g=r.graph.exportState();
 assert.equal(g.revision,2);assert.equal(g.noteLinks[0].origin,"suggested");assert.deepEqual(g.noteLinks[0].suggestion.terms,suggestion.terms);
 assert.deepEqual(g.noteBoards,[{id:newId(p,"note","a"),position:{x:40,y:90}}]);
 assert.equal(r.readingPlan.list()[0].revision,1);assert.equal(r.readingPlan.list()[0].state.currentPage,12);r.close();
});
test("missing source stays unavailable; captured literal not replaced and no fake work created",()=>{
 const f=fixture(),data=JSON.parse(f.capture().text),block=data.workspace.confirmed.documents[0].blocks[0];block.payload.sourceRef.id="missing";
 const p=prepare(f,{text:JSON.stringify(data)});assert.equal(p.report.ready,true);assert.equal(p.report.workspace.unavailable[0].recordUnavailable,true);
 const r=p.confirm({confirmed:true}),b=r.session.readBackup().documents[0].blocks[0];
 assert.equal(b.payload.literal,"Cita QA");assert.equal(r.projection.resolve(b.payload.sourceRef),null);assert.equal(r.snapshot.works.length,1);r.close();
});
test("reject cross-project references and cyclic final hierarchy",()=>{
 const f=fixture(),d=JSON.parse(f.capture().text);
 const problem=(id,parent)=>({kind:"problem",id,revisions:[{kind:"problem",id,schemaVersion:1,revision:1,data:{formulation:id,context:null,status:"active",parentProblemId:parent,questionLink:false}}]});
 d.academic.concepts=[problem("a","b"),problem("b","a")];
 assert.throws(()=>prepare(f,{text:JSON.stringify(d)}),{code:"INVALID"});
 d.academic.concepts=[];d.academic.arguments=[{kind:"position",id:"s",revisions:[{kind:"position",id:"s",schemaVersion:1,revision:1,data:{statement:"QA",attribution:null,problemRef:null,evidenceRefs:[{kind:"workProject",scopeKind:"project",projectId:"foreign",id:"w"}],links:[]}}]}];
 assert.throws(()=>prepare(f,{text:JSON.stringify(d)}),{code:"INVALID"});
});
test("reject same project, collisions and unverified actor; cancellation is terminal",()=>{
 const f=fixture();assert.throws(()=>prepare(f,{targetScope:f.scope}),{code:"INVALID"});
 assert.throws(()=>prepare(f,{allocateId:()=>"same"}),{code:"INVALID"});assert.throws(()=>prepare(f,{actor:{uid:"x",emailVerified:false}}),{code:"UNAUTHENTICATED"});
 const p=prepare(f);assert.equal(p.cancel(),true);assert.equal(p.cancel(),false);assert.throws(()=>p.confirm({confirmed:true}));
});
test("V2 historical snapshot remaps structural work ID but preserves literal, edition and unavailable revision",()=>{
 const f=fixture(),d=JSON.parse(f.capture().text),b=d.workspace.confirmed.documents[0].blocks[0];
 b.typeVersion=2;b.payload={schemaVersion:1,kind:"notebookCitation",literal:"Captura original QA",sourceRef:{kind:"workProject",...f.scope,id:"w"},noteRef:{kind:"note",...f.scope,id:"a"},noteRevision:3,sourceSnapshot:{workId:"w",title:"Edición original QA"},consultedEdition:{year:1980},bibliography:null,locator:{kind:"page",value:"7"}};
 const p=prepare(f,{text:JSON.stringify(d)});assert.deepEqual(p.report.workspace.unavailable[0].unavailableNoteRevisions,[3]);
 const r=p.confirm({confirmed:true}),c=r.session.readBackup().documents[0].blocks[0].payload;
 assert.equal(c.sourceSnapshot.workId,c.sourceRef.id);assert.equal(c.literal,"Captura original QA");assert.equal(c.consultedEdition.year,1980);assert.equal(c.noteRevision,3);r.close();
});
test("invalid academic semantics fail before a restore is exposed",()=>{
 const f=fixture(),d=JSON.parse(f.capture().text);d.academic.arguments=[{kind:"argument",id:"a",revisions:[{kind:"argument",id:"a",schemaVersion:1,revision:1,data:{statement:"Objeción QA",attribution:null,problemRef:null,evidenceRefs:[],links:[],kind:"objection",premises:[],conclusion:null}}]}];
 assert.throws(()=>prepare(f,{text:JSON.stringify(d)}),{code:"INVALID"});
});

test("round trip captures restored notebook and academic histories using the existing archive writer",()=>{
 const f=fixture(),def={id:"d",kind:"authorDefinition",text:"Texto QA",attribution:"Autor QA",sourceRef:{kind:"workLibrary",scopeKind:"library",id:"selected"},locator:null};
 f.concepts.create("concept","c",{label:"Concepto QA",language:null,definitions:[def],tags:[]});
 const p=prepare(f),r=p.confirm({confirmed:true});
 const text=captureProjectArchive({uid:actor.uid,scope:r.scope,project:r.project,snapshot:r.snapshot,readProjection:()=>r.projection,
  workspaceText:encodeWorkspaceBackup({scope:r.scope,confirmed:r.session.readBackup()}),protocol:r.protocol,concepts:r.concepts,arguments:r.arguments,readingPlan:r.readingPlan,bibliography:r.bibliography,graph:r.graph}).text;
 const a=decodeProjectArchive(text).data;assert.equal(a.notebook.library.length,1);
 assert.equal(a.academic.concepts[0].revisions[0].data.definitions[0].sourceRef.id,a.notebook.library[0].id);
 assert.equal(a.notebook.notes[0].source.workId,a.notebook.works[0].id);r.close();
});
test("pending content and operation evidence are not applied by restore",()=>{
 const f=fixture(),d=JSON.parse(f.capture().text);
 const b={id:"draft",pageId:"page",rank:2048,revision:1,status:"active",schemaVersion:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Confirmado QA"}]}};
 d.workspace.confirmed.documents[0].blocks.push(b);
 d.workspace.pending=[{schemaVersion:1,pageId:"page",scope:f.scope,blocks:[{blockId:"draft",baseRevision:1,type:"paragraph",typeVersion:1,confirmed:b.payload,draft:{content:[{text:"Pendiente QA"}]},operation:null,state:"dirty"}]}];
 const p=prepare(f,{text:JSON.stringify(d)}),r=p.confirm({confirmed:true});
 assert.equal(r.session.readBackup().documents[0].blocks.find(b=>b.type==="paragraph").payload.content[0].text,"Confirmado QA");
 assert.equal(r.recovery.drafts[0].draft.content[0].text,"Pendiente QA");assert.equal(r.recovery.drafts[0].blockId,newId(p,"block","draft"));assert.equal(r.recovery.requiresReview,true);r.close();
});

test("restored workspace is an inspection fixture, not a writable document repository",()=>{
 const f=fixture(),p=prepare(f),r=p.confirm({confirmed:true}),before=r.session.readBackup();
 const b=before.documents[0].blocks[0];
 assert.throws(()=>r.session.saveBlock({operationId:"edit",blockId:b.id,expectedRevision:b.revision,payload:b.payload}),{code:"READ_ONLY"});
 assert.deepEqual(r.session.readBackup(),before);r.close();
});
