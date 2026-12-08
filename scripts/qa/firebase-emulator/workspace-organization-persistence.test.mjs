import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,getDocFromServer,Timestamp} from "firebase/firestore";
import {planImportedOrganizationBaseline} from "../../../js/workspace/application/organization-persistence.js";
import {createOrganizationPersistenceEmulator} from "./workspace-organization-emulator.mjs";
const projectId="demo-workspace-organization-fixture",token="verified-alice-fixture";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8")}});
const port=createOrganizationPersistenceEmulator(projectId),scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"};
const u=["users","alice"],p=[...u,"projects","p"];
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore(),other=env.authenticatedContext("bob",{email_verified:true}).firestore();
const task={kind:"createTask",expectedRevision:0,id:"t",title:"Lectura",detail:null,dueOn:null};
const reflection={kind:"addReflection",expectedRevision:1,body:"  Reflexión QA\nsegunda línea  ",day:null};
const op=(command,operationId="op"+command.expectedRevision)=>({...request,operationId,command});
async function seed(){await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,...u),{});await setDoc(doc(db,...p),{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation"});});}
test("task, reflection and status transition survive independent SDK reopen; direct clients denied",async()=>{
 await seed();await port.mutate(op(task),token);await port.mutate(op(reflection),token);
 const row=(await port.read(request,token)).state.tasks[0];
 await port.mutate(op({kind:"reviseTask",expectedRevision:2,id:"t",expectedTaskRevision:1,data:{...row.data,status:"done"}}),token);
 const next=createOrganizationPersistenceEmulator(projectId);
 try{const r=(await next.read(request,token)).state;assert.equal(r.revision,3);assert.equal(r.tasks[0].data.status,"done");assert.equal(r.journal[1].body,reflection.body);assert.equal(r.journal[2].kind,"technical");}finally{await next.close();}
 for(const db of [owner,other])for(const [collection,id] of [["wsTasks","t"],["wsJournal","j1"],["wsOrganization","head"]]){await assertFails(getDocFromServer(doc(db,...p,collection,id)));await assertFails(setDoc(doc(db,...p,collection,id),{}));}
});
test("independent writers conflict at organization revision without duplicate journal events",async()=>{
 await seed();const next=createOrganizationPersistenceEmulator(projectId);
 try{const r=await Promise.allSettled([port.mutate(op(task,"a"),token),next.mutate(op({...task,id:"other"},"b"),token)]);assert.equal(r.filter(x=>x.status==="fulfilled").length,1);const s=(await port.read(request,token)).state;assert.equal(s.tasks.length,1);assert.equal(s.journal.length,1);}finally{await next.close();}
});
test("lost committed acknowledgement reconciles exact operation without repeating reflection",async()=>{
 await seed();await port.mutate(op(task),token);const lost=createOrganizationPersistenceEmulator(projectId,{afterCommit:()=>{throw Error("fixture lost ACK");}});
 try{await assert.rejects(lost.mutate(op(reflection),token),{code:"ACK_UNKNOWN"});}finally{await lost.close();}
 const result=await port.mutate(op(reflection),token);assert.equal(result.replayed,true);assert.equal(result.writeCount,0);assert.equal((await port.read(request,token)).state.journal.length,2);
 await assert.rejects(port.mutate(op({...reflection,body:"Distinta"}),token),{code:"CONFLICT"});
});
test("scope and account fences deny privileged read and mutation",async()=>{
 for(const fence of [["workspaceAccountLifecycle","alice"],[...u,"workspaceLifecycle","project-p"]]){
  await seed();await port.mutate(op(task),token);await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...fence),{}));
  await assert.rejects(port.read(request,token),{code:"NOT_FOUND"});await assert.rejects(port.mutate(op(reflection),token),{code:"NOT_FOUND"});
 }
});
test("unknown materialized document fails closed; production target and wrong credential refused",async()=>{
 await seed();assert.throws(()=>createOrganizationPersistenceEmulator("production-project"));
 await assert.rejects(port.read(request,"wrong"),{code:"UNAUTHENTICATED"});
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...p,"wsJournal","unknown"),{}));
 await assert.rejects(port.read(request,token),{code:"INVALID"});await assert.rejects(port.mutate(op(task),token),{code:"INVALID"});
});
test("imported baseline survives SDK reopen and genuine CAS mutation, without historical receipts",async()=>{
 await seed();
 const state={schemaVersion:1,revision:2,tasks:[{id:"imported",revision:2,data:{title:"Título final",detail:null,dueOn:null,status:"open"}}],
  journal:[{sequence:1,kind:"technical",event:"taskCreated",taskId:"imported",from:null,to:"open",taskRevision:1}]};
 const plan=planImportedOrganizationBaseline({actor:{uid:"alice",emailVerified:true},request,state});
 await env.withSecurityRulesDisabled(async ctx=>{
  for(const w of plan.writes)await setDoc(doc(ctx.firestore(),...w.path),{...w.fields,...Object.fromEntries(w.serverTimestampFields.map(k=>[k,Timestamp.fromMillis(1000)]))});
 });
 assert.deepEqual((await port.read(request,token)).state,state);
 const command={kind:"reviseTask",expectedRevision:2,id:"imported",expectedTaskRevision:2,data:{...state.tasks[0].data,status:"done"}};
 await port.mutate(op(command,"new-edit"),token);
 const next=createOrganizationPersistenceEmulator(projectId);
 try{const read=await next.read(request,token);assert.equal(read.state.revision,3);assert.equal(read.state.tasks[0].revision,3);assert.equal(read.state.journal[1].to,"done");
  assert.equal((await next.mutate(op(command,"new-edit"),token)).replayed,true);
 }finally{await next.close();}
 for(const db of [owner,other])await assertFails(setDoc(doc(db,...p,"wsOrganization","base-task-imported"),{}));
});
test.after(async()=>{await port.close();await env.cleanup();});
