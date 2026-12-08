import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {capturePersistedProjectArchive} from "../js/workspace/application/durable-project-archive.js";
import {decodeProjectArchive} from "../js/workspace/application/project-archive.js";
import {prepareSyntheticProjectRestore} from "../js/workspace/application/project-restore.js";
import {prepareDurableProjectRestore} from "../js/workspace/application/durable-project-restore.js";
import {createDurableProjectWritingSession,createDurableRestoreRecovery} from "../js/workspace/application/durable-project-writing-session.js";
import {planWorkspaceActivation} from "../js/workspace/application/workspace-activation-plan.js";
import {planDurableProjectMaterialization,RESTORE_MAX_WRITES} from "../js/workspace/application/durable-project-materialization.js";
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

function durablePreparation(text,targetScope={scopeKind:"project",projectId:"restored-project"}){
 let i=0;return prepareDurableProjectRestore({text,actor,targetScope,allocateId:()=>"new-restore-"+(++i)});
}
test("durable preparation remaps full V2 destination and preserves organization baseline",()=>{
 const source=capture(fixture()),before=source.text,p=durablePreparation(before),target=decodeProjectArchive(p.targetArchive).data;
 assert.equal(p.authorized,false);assert.equal(p.requiresReview,true);assert.deepEqual(p.physicalBlockers,[]);
 assert.equal(target.scope.projectId,"restored-project");assert.notEqual(target.workspace.confirmed.pages[0].id,"page");
 assert.equal(target.academic.protocol.at(-1).state.fields.problem,"Problema QA");
 assert.equal(target.notebook.readings[0].state.currentPage,12);assert.equal(target.graph.noteLinks.length,1);
 assert.deepEqual(p.organizationBaseline,target.organization);assert.equal(p.organizationBaseline.journal[0].body,"Reflexión QA");
 assert.equal(source.text,before);assert.equal(decodeProjectArchive(before).data.scope.projectId,"p");
});
test("durable preparation rejects same destination and V1 rather than dropping state",()=>{
 const a=capture(fixture());assert.throws(()=>durablePreparation(a.text,scope),{code:"INVALID"});
 const d=JSON.parse(a.text);d.schemaVersion=1;delete d.organization;
 assert.throws(()=>durablePreparation(JSON.stringify(d)),{code:"UNSUPPORTED"});
});
test("edited task archive needs an imported baseline rather than invented mutations",()=>{
 const d=JSON.parse(capture(fixture()).text);
 d.organization={schemaVersion:1,revision:2,tasks:[{id:"task-original",revision:2,data:{title:"Título actual",detail:null,dueOn:null,status:"open"}}],
  journal:[{sequence:1,kind:"technical",event:"taskCreated",taskId:"task-original",from:null,to:"open",taskRevision:1}]};
 const p=durablePreparation(JSON.stringify(d)),target=decodeProjectArchive(p.targetArchive).data;
 assert.ok(!p.physicalBlockers.includes("ORGANIZATION_IMPORTED_BASELINE"));assert.deepEqual(p.organizationBaseline,target.organization);
 assert.equal(target.organization.tasks[0].revision,2);assert.equal(target.organization.tasks[0].data.title,"Título actual");
 assert.notEqual(target.organization.tasks[0].id,"task-original");
});
test("historical checkpoint restore provenance is not fabricated from a portable V2 snapshot",()=>{
 const d=JSON.parse(capture(fixture()).text),w=d.workspace.confirmed,b=w.documents[0].blocks[0];
 w.checkpoints.push({id:"old-checkpoint",blockId:b.id,pageId:b.pageId,baseRevision:1,targetRevision:2,reason:"restoreCheckpoint",snapshot:structuredClone(b),createdAt:1000});
 b.revision=2;
 const p=durablePreparation(JSON.stringify(d)),target=decodeProjectArchive(p.targetArchive).data;
 assert.deepEqual(p.physicalBlockers,[]);assert.deepEqual(p.checkpointProvenanceUnavailable,[target.workspace.confirmed.checkpoints[0].id]);
 assert.equal(target.workspace.confirmed.checkpoints[0].reason,"restoreCheckpoint");
 assert.equal(target.workspace.confirmed.checkpoints[0].baseRevision,1);
 assert.equal(p.authorized,false);
});

function materialize(text,extra={}){
 let i=0;return planDurableProjectMaterialization({text,actor,targetScope:{scopeKind:"project",projectId:"restored-project"},allocateId:()=>"new-restore-"+(++i),activationId:"new-activation",title:"Restaurada",importedAt:t,...extra});
}
test("physical restore plan round trips all durable readers, creates only a paused new root and no old authority",()=>{
 const a=capture(fixture()),p=materialize(a.text),d=decodeProjectArchive(p.targetArchive).data;
 assert.equal(p.authorized,false);assert.ok(p.writes.length<RESTORE_MAX_WRITES);
 assert.ok(p.writes.every(w=>w.method==="create"));
 const root=p.writes.at(-1);assert.deepEqual(root.path,["users","alice","projects","restored-project"]);assert.equal(root.fields.status,"paused");assert.deepEqual(root.fields.workspaceActivatedAt,t);
 assert.equal(p.writes.find(w=>w.path.at(-2)==="wsConcepts"&&w.fields.recordType==="revision").fields.operationId,null);
 assert.equal(p.writes.find(w=>w.path.at(-2)==="wsProtocol"&&w.path.at(-1)==="r1").fields.operationId,null);
 assert.equal(p.writes.find(w=>w.path.at(-2)==="works").fields.wsReading.revision,2);
 assert.equal(d.notebook.library.length,1);assert.ok(p.writes.every(w=>!w.path.includes("p")));
 assert.ok(!JSON.stringify(p.writes).includes("fixture-epoch"));
});
test("materialization rejects invalid destination metadata and refuses oversized atomic import",()=>{
 const a=capture(fixture());
 assert.throws(()=>materialize(a.text,{title:" "}),{code:"INVALID"});
 assert.throws(()=>materialize(a.text,{importedAt:{seconds:-1,nanoseconds:0}}),{code:"INVALID"});
 const d=JSON.parse(a.text),page=d.workspace.confirmed.documents[0],b=page.blocks[0];
 for(let i=0;i<400;i++)page.blocks.push({...b,id:"extra-"+i,rank:2048*(i+1)});
 assert.throws(()=>materialize(JSON.stringify(d)),{code:"LIMIT"});
});

function writingSession(port,extra={}){
 let i=0;return createDurableProjectWritingSession({port:{environment:"emulator",ownerUid:uid,inspectRestore:async()=>{},...port},actor,sourceRequest:request,recovery:createDurableRestoreRecovery(uid),
  signal:new AbortController().signal,allocateId:()=>"writing-id-"+(++i),allocateProjectId:()=>"writing-project",allocateOperationId:()=>"writing-operation",...extra});
}
test("writing session captures only confirmed scoped V2 and requires explicit review before dispatch",async()=>{
 const source=capture(fixture());let calls=0;
 const s=writingSession({capture:async()=>source,restore:async r=>{calls++;assert.equal(r.confirmed,true);return {environment:"emulator",status:"confirmed",scope:r.scope,activationId:"fresh"};}});
 assert.equal((await s.capture()).text,source.text);
 await assert.rejects(s.confirm({confirmed:true}),{code:"INVALID"});
 const p=s.prepare(source.text,"Copia");assert.equal(p.requiresReview,true);assert.ok(p.estimatedWriteCount>1);assert.equal(p.unavailableNoteRevisionCount,0);assert.equal(calls,0);
 await assert.rejects(s.confirm({confirmed:false}),{code:"INVALID"});
 assert.equal((await s.confirm({confirmed:true})).scope.projectId,"writing-project");assert.equal(calls,1);assert.equal(s.state,"idle");s.close();
});
test("writing session reconciles exact request after ACK_UNKNOWN and refuses another target",async()=>{
 const source=capture(fixture()),sent=[];
 const s=writingSession({capture:async()=>source,restore:async r=>{sent.push(r);if(sent.length===1)throw Object.assign(Error("lost"),{code:"ACK_UNKNOWN"});if(sent.length===2)throw Object.assign(Error("fenced"),{code:"NOT_FOUND"});return {environment:"emulator",status:"confirmed",scope:r.scope,activationId:"fresh",replayed:true};}});
 s.prepare(source.text,"Copia");
 await assert.rejects(s.confirm({confirmed:true}),{code:"ACK_UNKNOWN"});
 assert.equal(s.state,"uncertain");assert.equal(s.cancel(),false);assert.throws(()=>s.prepare(source.text,"Otra"),{code:"CONFLICT"});
 await assert.rejects(s.confirm({confirmed:true}),{code:"NOT_FOUND"});assert.equal(s.state,"uncertain");
 assert.equal((await s.confirm({confirmed:true})).replayed,true);assert.deepEqual(sent[0],sent[1]);assert.deepEqual(sent[1],sent[2]);s.close();
});
test("writing session suppresses stale confirmation after close and rejects concurrent dispatch",async()=>{
 const source=capture(fixture());let release;
 const s=writingSession({capture:async()=>source,restore:r=>new Promise(resolve=>{release=()=>resolve({environment:"emulator",status:"confirmed",scope:r.scope,activationId:"fresh"});})});
 s.prepare(source.text,"Copia");const inFlight=s.confirm({confirmed:true});
 await assert.rejects(s.confirm({confirmed:true}),{code:"INVALID"});
 s.close();release();await assert.rejects(inFlight,{code:"SESSION_ENDED"});assert.equal(s.state,"closed");
});
test("writing session rejects non-emulator port and nonconfirmed capture",async()=>{
 assert.throws(()=>createDurableProjectWritingSession({port:{environment:"production"},actor,sourceRequest:request}),{code:"INVALID"});
 const s=writingSession({capture:async()=>({...capture(fixture()),confirmedOnly:false}),restore:async()=>{}});
 await assert.rejects(s.capture(),{code:"INVALID"});assert.equal(s.state,"idle");s.close();
});

test("writing review refuses restore exceeding atomic write limit before any port dispatch",()=>{
 const d=JSON.parse(capture(fixture()).text),page=d.workspace.confirmed.documents[0],b=page.blocks[0];
 for(let i=0;i<400;i++)page.blocks.push({...b,id:"oversized-"+i,rank:2048*(i+1)});
 let calls=0;const s=writingSession({capture:async()=>{calls++;},restore:async()=>{calls++;}});
 assert.throws(()=>s.prepare(JSON.stringify(d),"Copia grande"),{code:"LIMIT"});
 assert.equal(calls,0);assert.equal(s.state,"idle");s.close();
});

test("writing session rejects mismatched account capability and missing or retired lifetime",()=>{
 let calls=0;const port={capture:async()=>{calls++;},restore:async()=>{calls++;}};
 assert.throws(()=>writingSession({...port,ownerUid:"bob"}),{code:"UNAUTHENTICATED"});
 assert.throws(()=>writingSession(port,{signal:null}),{code:"INVALID"});
 const life=new AbortController();life.abort();
 assert.throws(()=>writingSession(port,{signal:life.signal}),{code:"SESSION_ENDED"});
 assert.equal(calls,0);
});

test("revocation suppresses both successful and rejected late archive responses",async()=>{
 for(const rejected of [false,true]){
  const life=new AbortController(),source=capture(fixture());let settle;
  const s=writingSession({capture:()=>new Promise((resolve,reject)=>{settle=()=>rejected?reject(Error("Private remote detail")):resolve(source);}),restore:async()=>{}},{signal:life.signal});
  const pending=s.capture();life.abort();settle();
  await assert.rejects(pending,{code:"SESSION_ENDED"});
  assert.equal(s.state,"closed");assert.equal(s.signal.aborted,true);
  assert.throws(()=>s.review,{code:"SESSION_ENDED"});
 }
});

test("revocation clears review and blocks confirmation and new allocations",async()=>{
 const life=new AbortController(),source=capture(fixture());let calls=0;
 const s=writingSession({capture:async()=>source,restore:async()=>{calls++;}},{signal:life.signal});
 s.prepare(source.text,"Privada");life.abort();
 assert.throws(()=>s.review,{code:"SESSION_ENDED"});
 assert.throws(()=>s.prepare(source.text,"Otra"),{code:"SESSION_ENDED"});
 await assert.rejects(s.confirm({confirmed:true}),{code:"SESSION_ENDED"});
 assert.equal(calls,0);s.close();
});

test("revocation during in-flight restore never publishes a late confirmation",async()=>{
 const life=new AbortController(),source=capture(fixture());let finish;
 const s=writingSession({capture:async()=>source,restore:r=>new Promise(resolve=>{finish=()=>resolve({environment:"emulator",status:"confirmed",scope:r.scope,activationId:"fresh"});})},{signal:life.signal});
 s.prepare(source.text,"Privada");const pending=s.confirm({confirmed:true});life.abort();finish();
 await assert.rejects(pending,{code:"SESSION_ENDED"});assert.equal(s.state,"closed");
});

test("retired restore retains only destination identity and blocks new work until read-only reconciliation",async()=>{
 const recovery=createDurableRestoreRecovery(uid),source=capture(fixture());
 let writes=0,reads=0;
 const port={capture:async()=>source,restore:async()=>{writes++;throw Object.assign(Error("lost"),{code:"ACK_UNKNOWN"});},
  inspectRestore:async p=>({environment:"emulator",...p,status:++reads===1?"unknown":"commitObserved"})};
 const a=writingSession(port,{recovery});a.prepare(source.text,"Private title");
 await assert.rejects(a.confirm({confirmed:true}),{code:"ACK_UNKNOWN"});a.close();
 assert.deepEqual(recovery.pending,{scope:{scopeKind:"project",projectId:"writing-project"},operationId:"writing-operation"});
 const b=writingSession(port,{recovery});
 assert.equal(b.state,"recovery");assert.throws(()=>b.prepare(source.text,"Otra"),{code:"CONFLICT"});
 assert.equal((await b.reconcile()).status,"unknown");assert.equal(b.state,"recovery");assert.ok(recovery.pending);
 assert.equal((await b.reconcile()).status,"commitObserved");assert.equal(b.state,"idle");assert.equal(recovery.pending,null);
 assert.equal(writes,1);b.close();
});

test("recovery identity cannot be shared across accounts or settled by a stale handle",()=>{
 const recovery=createDurableRestoreRecovery(uid),other=createDurableRestoreRecovery("bob");
 const port={capture:async()=>{},restore:async()=>{}};
 assert.throws(()=>writingSession(port,{recovery:other}),{code:"UNAUTHENTICATED"});
 const h=recovery.reserve({scope,operationId:"first"});
 assert.throws(()=>recovery.reserve({scope,operationId:"second"}),{code:"CONFLICT"});
 assert.equal(recovery.settle({...h}),false);assert.equal(recovery.settle(h),true);
 const next=recovery.reserve({scope,operationId:"second"});assert.equal(recovery.settle(h),false);assert.equal(recovery.pending,next);
});

test("definitive precommit rejection clears reservation but closing during dispatch does not",async()=>{
 const recovery=createDurableRestoreRecovery(uid),source=capture(fixture());
 const s=writingSession({capture:async()=>source,restore:async()=>{throw Object.assign(Error("conflict"),{code:"CONFLICT"});}},{recovery});
 s.prepare(source.text,"Copia");await assert.rejects(s.confirm({confirmed:true}),{code:"CONFLICT"});
 assert.equal(recovery.pending,null);assert.equal(s.cancel(),true);s.close();
 const life=new AbortController();let finish;
 const a=writingSession({capture:async()=>source,restore:r=>new Promise(resolve=>{finish=()=>resolve({environment:"emulator",status:"confirmed",scope:r.scope,activationId:"fresh"});})},{recovery,signal:life.signal});
 a.prepare(source.text,"Copia");const promise=a.confirm({confirmed:true});life.abort();finish();
 await assert.rejects(promise,{code:"SESSION_ENDED"});assert.ok(recovery.pending);
});

test("revoked read-only reconciliation cannot clear or publish pending identity",async()=>{
 const recovery=createDurableRestoreRecovery(uid),life=new AbortController();let finish;
 const handle=recovery.reserve({scope,operationId:"pending"});
 const s=writingSession({capture:async()=>{},restore:async()=>{},inspectRestore:p=>new Promise(resolve=>{finish=()=>resolve({environment:"emulator",...p,status:"commitObserved"});})},{recovery,signal:life.signal});
 const pending=s.reconcile();life.abort();finish();
 await assert.rejects(pending,{code:"SESSION_ENDED"});assert.equal(recovery.pending,handle);
});

test("archive session never exposes raw private errors, details or unknown SDK codes",async()=>{
 const marker="PRIVATE-MARKER-13B3",source=capture(fixture()),recovery=createDurableRestoreRecovery(uid);
 const secret=code=>Object.assign(Error(marker,{cause:Error(marker)}),{code,details:{body:marker}});
 const clean=(code)=>error=>{
  assert.equal(error.code,code);
  assert.equal(error.cause,undefined);assert.equal(error.details,undefined);
  assert.ok(!String(error).includes(marker));assert.ok(!String(error.stack).includes(marker));assert.ok(!JSON.stringify(error).includes(marker));return true;
 };
 const s=writingSession({capture:async()=>{throw secret(marker);},restore:async()=>{throw secret(marker);}},{recovery});
 await assert.rejects(s.capture(),clean("UNAVAILABLE"));
 s.prepare(source.text,"Copia");await assert.rejects(s.confirm({confirmed:true}),clean("ACK_UNKNOWN"));
 assert.equal(s.state,"uncertain");s.close();
 const fresh=writingSession({capture:async()=>source,restore:async()=>{},inspectRestore:async()=>{throw secret("NOT_FOUND");}},{recovery});
 await assert.rejects(fresh.reconcile(),clean("NOT_FOUND"));assert.ok(recovery.pending);fresh.close();
 const malformed=writingSession({capture:async()=>source,restore:async()=>{}},{allocateId:()=>{throw secret(marker);}});
 assert.throws(()=>malformed.prepare(source.text,"Copia"),clean("INVALID"));assert.equal(malformed.state,"idle");malformed.close();
});

test("definitive restore error retains bounded code without private diagnostic",async()=>{
 const recovery=createDurableRestoreRecovery(uid),source=capture(fixture());
 const s=writingSession({capture:async()=>source,restore:async()=>{throw Object.assign(Error("Private source text"),{code:"CONFLICT",metadata:{body:"Private source text"}});}},{recovery});
 s.prepare(source.text,"Copia");
 await assert.rejects(s.confirm({confirmed:true}),error=>error.code==="CONFLICT"&&!String(error).includes("Private source text")&&error.metadata===undefined);
 assert.equal(recovery.pending,null);assert.equal(s.state,"review");s.close();
});

test("reviewed archive surfaces have no direct telemetry, browser storage or generic network sinks",async()=>{
 const paths=[
  "js/workspace/application/durable-project-archive.js",
  "js/workspace/application/durable-project-materialization.js",
  "js/workspace/application/durable-project-restore.js",
  "js/workspace/application/project-archive.js",
  "js/workspace/application/project-restore.js",
  "js/workspace/application/workspace-backup.js",
  "js/workspace/application/durable-project-writing-session.js",
  "js/workspace/components/project-writing-view.js",
  "scripts/qa/firebase-emulator/workspace-project-archive-emulator.mjs"
 ];
 // Directed source tripwire, not a proof of absence of indirect sinks.
 const sink=/\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|console|analytics|telemetry|postMessage|BroadcastChannel|caches)\b/i;
 for(const path of paths){
  const source=await readFile(new URL("../"+path,import.meta.url),"utf8");
  assert.ok(!sink.test(source),"Review new direct private-data sink in "+path);
 }
});

test("restored paused root retains activation identity and is never activated a second time",()=>{
 const p=materialize(capture(fixture()).text),root=p.writes.at(-1).fields;
 const plan=planWorkspaceActivation({actor,request:{scope:{scopeKind:"project",projectId:"restored-project"},operationId:"another-activation"},observation:{account:{},root,inventory:null,lifecycle:null}});
 assert.equal(plan.status,"alreadyActive");assert.deepEqual(plan.writes,[]);
 const partial={workspaceRestoreOperationId:"orphan-marker",status:"active"};
 assert.throws(()=>planWorkspaceActivation({actor,request:{scope,operationId:"activate-new"},observation:{account:{},root:partial,inventory:{complete:true,nonemptyCollections:[],hasNestedDescendants:false},lifecycle:null}}),{code:"READ_ONLY"});
});
