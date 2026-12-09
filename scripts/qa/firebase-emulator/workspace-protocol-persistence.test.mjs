import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,updateDoc,getDocFromServer} from "firebase/firestore";
import {createProtocolPersistenceEmulator} from "./workspace-protocol-emulator.mjs";
const projectId="demo-workspace-protocol-fixture",token="verified-alice-fixture";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const port=createProtocolPersistenceEmulator(projectId),scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"};
const u=["users","alice"],p=[...u,"projects","p"],head=[...p,"wsProtocol","head"];
const root={workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta canónica"};
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const other=env.authenticatedContext("bob",{email_verified:true}).firestore();
async function seed(){await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,...u),{});await setDoc(doc(db,...p),root);});}
const revise=(id="op1",expectedRevision=0,problem="Reflexión")=>({...request,operationId:id,expectedRevision,state:{templateId:"analytic",fields:{problem}}});
test("durable protocol reopens from independent Admin SDK and retains literal history and live question",async()=>{
 await seed();assert.equal((await port.read(request,token)).current.revision,0);
 const first=await port.revise(revise(),token);assert.equal(first.writeCount,3);assert.equal(first.revision,1);
 await port.revise(revise("op2",1,"  Segunda formulación  "),token);
 await updateDoc(doc(owner,...p),{researchQuestion:"Otra pregunta"});
 const next=createProtocolPersistenceEmulator(projectId);
 try{const r=await next.read(request,token);assert.equal(r.current.revision,2);assert.equal(r.current.state.fields.problem,"  Segunda formulación  ");assert.equal(r.history[1].state.fields.problem,"Reflexión");assert.equal(r.question,"Otra pregunta");}finally{await next.close();}
 for(const db of [owner,other]){await assertFails(getDocFromServer(doc(db,...head)));await assertFails(setDoc(doc(db,...head),{revision:99}));}
});
test("two independent writes from same revision cannot both commit; losing draft remains caller-owned",async()=>{
 await seed();const next=createProtocolPersistenceEmulator(projectId);
 try{
  const outcomes=await Promise.allSettled([port.revise(revise("a",0,"Uno"),token),next.revise(revise("b",0,"Dos"),token)]);
  assert.equal(outcomes.filter(x=>x.status==="fulfilled").length,1);
  const r=await port.read(request,token);assert.equal(r.current.revision,1);assert.equal(r.history.length,2);
 }finally{await next.close();}
});
test("lost postcommit acknowledgement reconciles exact historical operation without another revision",async()=>{
 await seed();const lost=createProtocolPersistenceEmulator(projectId,{afterCommit:()=>{throw Error("fixture lost ACK");}});
 try{await assert.rejects(lost.revise(revise(),token),{code:"ACK_UNKNOWN"});}finally{await lost.close();}
 const r=await port.revise(revise(),token);assert.equal(r.replayed,true);assert.equal(r.writeCount,0);assert.equal((await port.read(request,token)).history.length,2);
 await assert.rejects(port.revise(revise("op1",0,"Different"),token),{code:"CONFLICT"});
});
test("scope and account fence deny privileged protocol read and edit",async()=>{
 for(const fence of [["workspaceAccountLifecycle","alice"],[...u,"workspaceLifecycle","project-p"]]){
  await seed();await port.revise(revise(),token);
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...fence),{}));
  await assert.rejects(port.read(request,token),{code:"NOT_FOUND"});await assert.rejects(port.revise(revise("op2",1),token),{code:"NOT_FOUND"});
 }
});
test("unexpected protocol document blocks read and edit; production target and wrong credential refused",async()=>{
 await seed();assert.throws(()=>createProtocolPersistenceEmulator("production-project"));
 await assert.rejects(port.read(request,"other"),{code:"UNAUTHENTICATED"});
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...p,"wsProtocol","unexpected"),{}));
 await assert.rejects(port.read(request,token),{code:"INVALID"});await assert.rejects(port.revise(revise(),token),{code:"INVALID"});
});
test.after(async()=>{await port.close();await env.cleanup();});
