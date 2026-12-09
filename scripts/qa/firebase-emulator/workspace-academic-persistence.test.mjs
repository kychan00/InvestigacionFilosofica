import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,deleteDoc,getDocFromServer} from "firebase/firestore";
import {createAcademicPersistenceEmulator} from "./workspace-academic-emulator.mjs";
const projectId="demo-workspace-academic-fixture",token="verified-alice-fixture";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8")}});
const port=createAcademicPersistenceEmulator(projectId),scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"};
const u=["users","alice"],p=[...u,"projects","p"],work=[...p,"works","w"],head=[...p,"wsConcepts","c~head"];
const ref={kind:"workProject",...scope,id:"w"},node=(kind,id)=>({kind,...scope,id});
const concept={label:"Justicia",language:"es",definitions:[{id:"d",kind:"authorDefinition",text:"Literal",attribution:"Autora",sourceRef:ref,locator:null}],tags:[]};
const problem={formulation:"Problema",context:null,status:"active",parentProblemId:null,questionLink:false};
const position={statement:"Posición",attribution:null,problemRef:node("problem","p"),evidenceRefs:[ref],links:[]};
const argument={...position,kind:"objection",premises:[{id:"p1",text:"Premisa"}],conclusion:null,links:[{id:"l",predicate:"objects_to",to:node("position","s"),evidenceRefs:[]}]};
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore(),other=env.authenticatedContext("bob",{email_verified:true}).firestore();
async function seed(){await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,...u),{});await setDoc(doc(db,...p),{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta"});await setDoc(doc(db,...work),{title:"Obra"});});}
const op=(kind,id,data,expectedRevision=0,operationId=kind+"-"+id+"-"+expectedRevision)=>({...request,kind,id,data,expectedRevision,operationId});
test("four academic kinds survive independent SDK reopen with directed objection and canonical evidence",async()=>{
 await seed();for(const [k,id,d] of [["problem","p",problem],["concept","c",concept],["position","s",position],["argument","a",argument]])assert.equal((await port.revise(op(k,id,d),token)).writeCount,2);
 await port.revise(op("concept","c",{...concept,label:"Revisión"},1),token);
 const next=createAcademicPersistenceEmulator(projectId);
 try{const r=await next.read(request,token);assert.equal(r.histories.length,4);assert.equal(r.histories.find(h=>h.kind==="concept").revisions.length,2);assert.equal(r.relations[0].to.id,"s");}finally{await next.close();}
 for(const db of [owner,other]){await assertFails(getDocFromServer(doc(db,...head)));await assertFails(setDoc(doc(db,...head),{}));}
});
test("missing canonical source preserves history but blocks new attribution",async()=>{
 await seed();await port.revise(op("concept","c",concept),token);
 await deleteDoc(doc(owner,...work));
 assert.equal((await port.read(request,token)).histories.length,1);
 await assert.rejects(port.revise(op("concept","new",concept),token),{code:"NOT_FOUND"});
});
test("two independent writers cannot both create same academic record",async()=>{
 await seed();const next=createAcademicPersistenceEmulator(projectId);
 try{const results=await Promise.allSettled([port.revise(op("concept","c",concept,0,"one"),token),next.revise(op("concept","c",{...concept,label:"Otro"},0,"two"),token)]);assert.equal(results.filter(x=>x.status==="fulfilled").length,1);assert.equal((await port.read(request,token)).histories[0].revisions.length,1);}finally{await next.close();}
});
test("lost acknowledgment replays exact operation without additional history",async()=>{
 await seed();const lost=createAcademicPersistenceEmulator(projectId,{afterCommit:()=>{throw Error("fixture lost ACK");}});
 try{await assert.rejects(lost.revise(op("concept","c",concept),token),{code:"ACK_UNKNOWN"});}finally{await lost.close();}
 const r=await port.revise(op("concept","c",concept),token);assert.equal(r.replayed,true);assert.equal(r.writeCount,0);
 await assert.rejects(port.revise(op("concept","c",{...concept,label:"Distinto"}),token),{code:"CONFLICT"});
});
test("account and scope tombstones block privileged academic writes and reads",async()=>{
 for(const path of [["workspaceAccountLifecycle","alice"],[...u,"workspaceLifecycle","project-p"]]){
  await seed();await port.revise(op("concept","c",concept),token);await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...path),{}));
  await assert.rejects(port.read(request,token),{code:"NOT_FOUND"});await assert.rejects(port.revise(op("concept","c",concept,1),token),{code:"NOT_FOUND"});
 }
 assert.throws(()=>createAcademicPersistenceEmulator("production-project"));
 await assert.rejects(port.read(request,"wrong"),{code:"UNAUTHENTICATED"});
});
test.after(async()=>{await port.close();await env.cleanup();});
