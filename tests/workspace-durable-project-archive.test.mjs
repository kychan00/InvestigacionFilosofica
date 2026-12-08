import test from "node:test";
import assert from "node:assert/strict";
import {capturePersistedProjectArchive} from "../js/workspace/application/durable-project-archive.js";
import {decodeProjectArchive} from "../js/workspace/application/project-archive.js";
import {prepareSyntheticProjectRestore} from "../js/workspace/application/project-restore.js";
import {planPersistedProtocolRevision} from "../js/workspace/application/protocol-persistence.js";
import {planPersistedAcademicRevision} from "../js/workspace/application/academic-persistence.js";
import {planPersistedOrganizationMutation} from "../js/workspace/application/organization-persistence.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {normalizeRelation} from "../js/research-notes-atlas-model.js";
const uid="alice",actor={uid,emailVerified:true},scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},t={seconds:1,nanoseconds:0};
const work={id:"w",title:"Obra QA",type:"book",year:2020,authors:[{name:"Autor QA"}]};
const link=normalizeRelation({fromId:"a",toId:"b",type:"comparison",description:"Declarada"});
const ref={kind:"workLibrary",scopeKind:"library",id:"selected"};
function fixture(){
 const note=id=>({id,...newResearchNote(work,{type:"idea",title:"Nota "+id,body:"Texto literal"}),linkIds:[link.id]});
 const o={account:{},accountFence:null,scopeFence:null,root:{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta canónica"},complete:true,
  workspace:{wsPages:[{id:"page",data:{schemaVersion:1,title:"Escrito",parentPageId:null,rank:1024,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:t,updatedAt:t}}],
   wsBlocks:[{id:"block",data:{schemaVersion:1,pageId:"page",rank:1024,status:"active",revision:1,type:"workRef",typeVersion:1,payload:{ref},lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t}}],wsRevisions:[]},
  protocol:[],academic:[],organization:[],
  notebook:{library:[{...work,id:"selected"},{...work,id:"private",title:"No exportar"}],works:[{...work,wsReading:{schemaVersion:1,assignmentEpoch:"fixture-epoch-000001",revision:2,state:{role:"primary",status:"reading",currentPage:12,totalPages:50},updatedAt:t}}],notes:[note("a"),note("b")]},
  graph:{complete:true,noteLinks:[{id:link.id,data:link}],noteBoards:[{id:"a",data:{x:20,y:30}}]},bibliographies:[{id:"w",exists:false,record:null}]};
 const common={account:o.account,accountFence:null,scopeFence:null,root:o.root,complete:true};
 function stage(plan,target,multi=false){for(const w of plan.writes)target.push({...(multi?{collection:w.path.at(-2)}:{}),id:w.path.at(-1),data:structuredClone({...w.fields,...Object.fromEntries(w.serverTimestampFields.map(k=>[k,t]))})});}
 stage(planPersistedProtocolRevision({actor,request:{...request,operationId:"protocol-op",expectedRevision:0,state:{templateId:"analytic",fields:{problem:"Problema QA"}}},observation:{...common,records:[]}}),o.protocol);
 stage(planPersistedAcademicRevision({actor,request:{...request,operationId:"academic-op",kind:"concept",id:"c",expectedRevision:0,data:{label:"Concepto",language:null,definitions:[],tags:[]}},observation:{...common,records:[],notebook:o.notebook}}),o.academic,true);
 stage(planPersistedOrganizationMutation({actor,request:{...request,operationId:"org-op",command:{kind:"addReflection",expectedRevision:0,body:"Reflexión QA",day:null}},observation:{...common,records:[]}}),o.organization,true);
 return o;
}
const capture=o=>capturePersistedProjectArchive({actor,request,observation:o});
test("durable V2 archive preserves all confirmed sections without operational authority or unrelated library",()=>{
 const a=capture(fixture()),d=decodeProjectArchive(a.text).data;
 assert.equal(d.schemaVersion,2);assert.equal(d.project.researchQuestion,"Pregunta canónica");
 assert.equal(d.academic.protocol.at(-1).state.fields.problem,"Problema QA");assert.equal(d.academic.concepts.length,1);
 assert.equal(d.organization.journal[0].body,"Reflexión QA");assert.equal(d.graph.noteLinks[0].type,"comparison");assert.deepEqual(d.graph.noteBoards[0].position,{x:20,y:30});
 assert.equal(d.notebook.readings[0].state.currentPage,12);assert.deepEqual(d.notebook.library.map(w=>w.id),["selected"]);
 assert.deepEqual(d.workspace.pending,[]);assert.equal(d.workspace.uncertain,null);
 for(const forbidden of ["fixture-epoch","academic-op","protocol-op","org-op","No exportar"])assert.ok(!a.text.includes(forbidden));
 assert.equal(a.confirmedOnly,true);assert.equal(a.restoreMode,"isolatedPreview");
});
test("captured archive passes existing remapped read-only restoration preview",()=>{
 const a=capture(fixture());let i=0;
 const plan=prepareSyntheticProjectRestore({text:a.text,actor:{uid:"new-owner",emailVerified:true},targetScope:{scopeKind:"project",projectId:"new-project"},allocateId:()=>"restored-"+(++i)});
 assert.equal(plan.report.ready,true);const r=plan.confirm({confirmed:true});
 try{assert.equal(r.protocol.get().state.fields.problem,"Problema QA");assert.equal(r.organization.exportState().journal[0].body,"Reflexión QA");assert.equal(r.readingPlan.list()[0].state.currentPage,12);assert.notEqual(r.graph.exportState().noteBoards[0].id,"a");}finally{r.close();}
});
test("incomplete capture, orphan block and missing bibliography coverage reject whole archive",()=>{
 for(const change of [o=>o.complete=false,o=>o.workspace.wsPages=[],o=>o.bibliographies=[],o=>o.graph.complete=false,o=>o.organization.pop()]){
  const o=fixture();change(o);assert.throws(()=>capture(o),e=>["INVALID","LIMIT"].includes(e.code));
 }
});
test("fenced scope or incompatible persisted reading cannot silently export a blank replacement",()=>{
 for(const key of ["accountFence","scopeFence"]){const o=fixture();o[key]={};assert.throws(()=>capture(o),{code:"NOT_FOUND"});}
 const o=fixture();o.notebook.works[0].wsReading=null;assert.throws(()=>capture(o),{code:"READ_ONLY"});
});
