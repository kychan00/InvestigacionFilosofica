import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticResearchOrganization as create,validateOrganizationArchive as validate} from "../js/workspace/application/research-organization.js";
import {captureProjectArchive,decodeProjectArchive} from "../js/workspace/application/project-archive.js";
import {prepareSyntheticProjectRestore} from "../js/workspace/application/project-restore.js";
import {createProjectArchiveFixture as fixture} from "./fixtures/workspace-project-archive-fixture.mjs";
const uid="owner-QA",scope={scopeKind:"project",projectId:"p"};
const org=()=>create({uid,scope}),createTask=(o,id="t",extra={})=>o.createTask({expectedRevision:o.exportState().revision,id,title:"Consultar obra QA",...extra});
const reflection=(o,extra={})=>o.addReflection({expectedRevision:o.exportState().revision,body:"Cambió mi interpretación QA",...extra});
const revise=(o,row,patch)=>o.reviseTask({expectedRevision:o.exportState().revision,id:row.id,expectedTaskRevision:row.revision,data:{...row.data,...patch}});
test("empty organization has no imposed methodology, dates or tasks",()=>{
 const o=org();assert.deepEqual(o.exportState(),{schemaVersion:1,revision:0,tasks:[],journal:[]});
 const r=reflection(o);assert.equal(r.day,null);assert.equal(r.kind,"reflection");assert.equal(r.body,"Cambió mi interpretación QA");
 assert.ok(Object.isFrozen(o.exportState().journal));o.close();
});
test("technical events and investigator reflections have separate schemas and order",()=>{
 const o=org(),t=createTask(o);reflection(o,{body:"  Reflexión QA\nsegunda línea  ",day:"2026-12-07"});revise(o,t,{status:"done"});
 const j=o.exportState().journal;assert.deepEqual(j.map(e=>[e.sequence,e.kind]),[[1,"technical"],[2,"reflection"],[3,"technical"]]);
 assert.deepEqual(j[2],{sequence:3,kind:"technical",event:"taskStatusChanged",taskId:"t",from:"open",to:"done",taskRevision:2});
 assert.equal(j[1].body,"  Reflexión QA\nsegunda línea  ");assert.equal(Object.hasOwn(j[2],"body"),false);
});
test("task due dates are optional civil dates with no inferred timestamp",()=>{
 const o=org(),t=createTask(o,"t",{dueOn:"2028-02-29"});assert.equal(t.data.dueOn,"2028-02-29");assert.equal(createTask(o,"other").data.dueOn,null);
 assert.throws(()=>createTask(o,"bad",{dueOn:"2026-02-29"}),{code:"INVALID"});assert.throws(()=>reflection(o,{day:"2026-12-07T12:00:00Z"}),{code:"INVALID"});
});
test("CAS conflict and no-op leave state unchanged",()=>{
 const o=org(),t=createTask(o);reflection(o);const before=o.exportState();
 assert.throws(()=>o.reviseTask({expectedRevision:1,id:t.id,expectedTaskRevision:1,data:{...t.data,status:"done"}}),{code:"CONFLICT"});
 assert.throws(()=>o.reviseTask({expectedRevision:2,id:t.id,expectedTaskRevision:0,data:{...t.data,status:"done"}}),{code:"CONFLICT"});
 assert.equal(revise(o,t,{}),before.tasks[0]);assert.deepEqual(before.tasks[0],t);assert.equal(o.exportState(),before);
});
test("metadata editing does not invent a reflection or status event; archived tasks stay recoverable",()=>{
 const o=org(),t=createTask(o);const edited=revise(o,t,{title:"Otro título QA",detail:"Detalle QA"});
 assert.equal(o.exportState().journal.length,1);const a=revise(o,edited,{status:"archived"});revise(o,a,{status:"open"});
 assert.equal(o.exportState().journal.length,3);assert.equal(o.get("t").revision,4);
 assert.deepEqual(validate(o.exportState()),o.exportState());
});
test("invalid archived status chains, extraneous fields and forged revision fail closed",()=>{
 const o=org(),t=createTask(o);revise(o,t,{status:"done"});
 for(const mutation of [d=>d.journal[1].from="archived",d=>d.journal[1].body="Inventada",d=>d.journal[0].taskId="absent",d=>d.revision++,d=>d.journal[1].sequence=9,d=>d.tasks[0].data.status="open"]){
  const d=JSON.parse(JSON.stringify(o.exportState()));mutation(d);assert.throws(()=>validate(d),{code:"INVALID"});
 }
});
test("limits reject mutation before publishing a partial task or journal event",()=>{
 const o=org();assert.throws(()=>reflection(o,{body:"x".repeat(8193)}),{code:"LIMIT"});assert.equal(o.exportState().revision,0);
 for(let i=0;i<500;i++)createTask(o,"t"+i);
 const before=o.exportState();assert.throws(()=>createTask(o,"overflow"),{code:"LIMIT"});assert.equal(o.exportState(),before);
});
test("scope closure rejects reads and writes; personal scope not allowed",()=>{
 assert.throws(()=>create({uid,scope:{scopeKind:"personal"}}),{code:"READ_ONLY"});const o=org();o.close();
 assert.throws(()=>o.exportState(),{code:"SESSION_ENDED"});assert.throws(()=>o.addReflection({expectedRevision:0,body:"QA"}),{code:"SESSION_ENDED"});
});
test("project archive V2 captures organization and restores remapped task IDs, while V1 remains readable",()=>{
 const f=fixture(),organization=create({uid:f.uid,scope:f.scope});
 const t=createTask(organization);reflection(organization);revise(organization,t,{status:"done"});
 const archive=captureProjectArchive({...f,organization}),decoded=decodeProjectArchive(archive.text);
 assert.equal(decoded.data.schemaVersion,2);assert.equal(decoded.summary.tasks,1);assert.equal(decoded.summary.journalEntries,3);
 assert.equal(decodeProjectArchive(f.capture().text).data.schemaVersion,1);
 let i=0;const p=prepareSyntheticProjectRestore({text:archive.text,actor:{uid:"new-owner",emailVerified:true},targetScope:{scopeKind:"project",projectId:"new-project"},allocateId:()=>"copy-"+(++i)});
 const r=p.confirm({confirmed:true}),state=r.organization.exportState();
 assert.equal(state.tasks[0].data.status,"done");assert.equal(state.journal[1].body,"Cambió mi interpretación QA");
 assert.notEqual(state.tasks[0].id,t.id);assert.equal(state.journal[2].taskId,state.tasks[0].id);
 assert.deepEqual(decoded.data.organization,organization.exportState());r.close();
});
test("archive rejects another owner's organization and malformed V2 payload",()=>{
 const f=fixture(),foreign=create({uid:"foreign",scope:f.scope});
 assert.throws(()=>captureProjectArchive({...f,organization:foreign}),{code:"READ_ONLY"});
 const d=JSON.parse(f.capture().text);d.schemaVersion=2;assert.throws(()=>decodeProjectArchive(JSON.stringify(d)),{code:"INVALID"});
 d.organization={schemaVersion:1,revision:1,tasks:[],journal:[]};assert.throws(()=>decodeProjectArchive(JSON.stringify(d)),{code:"INVALID"});
});
