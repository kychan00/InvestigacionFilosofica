import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {doc,setDoc,Timestamp,getDocFromServer,updateDoc,deleteField} from "firebase/firestore";
import {createHash} from "node:crypto";
import {createProjectArchiveEmulator} from "./workspace-project-archive-emulator.mjs";
import {createDurableProjectWritingSession,createDurableRestoreRecovery} from "../../../js/workspace/application/durable-project-writing-session.js";
import {decodeProjectArchive} from "../../../js/workspace/application/project-archive.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
const projectId="demo-workspace-archive-fixture",token="verified-alice-fixture";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8")}});
const port=createProjectArchiveEmulator(projectId),scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},u=["users","alice"],p=[...u,"projects","p"],t=Timestamp.fromMillis(1000);
const work={id:"w",title:"Obra ficticia",type:"book",authors:[{name:"Autor QA"}]};
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
async function seed(uid="alice",clear=true){
 const u=["users",uid],p=[...u,"projects","p"];
 if(clear)await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),base={schemaVersion:1,activationId:"activation"};
  for(const [path,data] of [
   [u,{}],[p,{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:uid==="alice"?"Pregunta":"Pregunta privada Bob"}],
   [[...p,"works","w"],{...work,wsReading:{schemaVersion:1,assignmentEpoch:"fixture-epoch-000001",revision:1,state:{role:"primary",status:"reading",currentPage:3,totalPages:10},updatedAt:t}}],
   [[...u,"library","private"],{...work,title:"Excluir privada"}],
   [[...p,"notes","n"],{...newResearchNote(work,{type:"idea",body:"Texto QA"}),createdAt:t,updatedAt:t}],
   [[...p,"noteBoards","n"],{x:12,y:30,updatedAt:t}],
   [[...p,"wsPages","page"],{schemaVersion:1,title:"Escrito",parentPageId:null,rank:1024,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:t,updatedAt:t}],
   [[...p,"wsBlocks","b"],{schemaVersion:1,pageId:"page",rank:1024,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Párrafo"}]},lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t}],
   [[...p,"wsConcepts","c~head"],{...base,recordType:"head",kind:"concept",id:"c",revision:1,updatedAt:t}],
   [[...p,"wsConcepts","c~1"],{...base,recordType:"revision",kind:"concept",id:"c",revision:1,operationId:"create-c",data:{label:"Concepto",language:null,definitions:[],tags:[]},createdAt:t}],
   [[...p,"wsOrganization","head"],{...base,revision:1,updatedAt:t}],
   [[...p,"wsOrganization","op-reflection"],{...base,operationId:"reflection",revision:1,command:{kind:"addReflection",expectedRevision:0,body:"Reflexión",day:null},createdAt:t}],
   [[...p,"wsJournal","j1"],{...base,entry:{sequence:1,kind:"reflection",body:"Reflexión",day:null},createdAt:t}]
  ])await setDoc(doc(db,...path),data);
 });
}
test("single transaction captures confirmed editor, canonical notebook, readings, academic and organization",async()=>{
 await seed();const a=await port.capture(request,token),d=decodeProjectArchive(a.text).data;
 assert.equal(d.workspace.confirmed.documents[0].blocks[0].payload.content[0].text,"Párrafo");
 assert.equal(d.notebook.readings[0].state.currentPage,3);assert.equal(d.notebook.notes.length,1);assert.deepEqual(d.notebook.library,[]);
 assert.equal(d.academic.concepts[0].revisions[0].data.label,"Concepto");assert.equal(d.organization.journal[0].body,"Reflexión");
 assert.deepEqual(d.graph.noteBoards[0].position,{x:12,y:30});
 assert.ok(!a.text.includes("fixture-epoch"));assert.ok(!a.text.includes("Excluir privada"));
 const other=createProjectArchiveEmulator(projectId);try{assert.equal((await other.capture(request,token)).text,a.text);}finally{await other.close();}
 assert.equal((await getDocFromServer(doc(owner,...p,"wsBlocks","b"))).data().revision,1);
});
test("archive fails closed on tombstones or incompatible history; no production credential",async()=>{
 await seed();assert.throws(()=>createProjectArchiveEmulator("production-project"));await assert.rejects(port.capture(request,"wrong"),{code:"UNAUTHENTICATED"});
 for(const fence of [["workspaceAccountLifecycle","alice"],[...u,"workspaceLifecycle","project-p"]]){
  await seed();await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...fence),{}));await assert.rejects(port.capture(request,token),{code:"NOT_FOUND"});
 }
 await seed();await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...p,"wsProtocol","unexpected"),{}));
 await assert.rejects(port.capture(request,token),{code:"INVALID"});
});
const targetScope={scopeKind:"project",projectId:"restored"},target=[...u,"projects","restored"];
const restoration=text=>({scope:targetScope,operationId:"restore-op",title:"Investigación restaurada",text,confirmed:true});
async function inspect(path){let result;await env.withSecurityRulesDisabled(async ctx=>{const s=await getDocFromServer(doc(ctx.firestore(),...path));result=s.exists()?s.data():null;});return result;}
test("durable restore commits complete new paused project, independent reopen and source unchanged",async()=>{
 await seed();const before=await port.capture(request,token),cmd=restoration(before.text),result=await port.restore(cmd,token);
 assert.equal(result.status,"confirmed");assert.equal(result.replayed,false);assert.ok(result.writeCount>1);
 const next=createProjectArchiveEmulator(projectId);
 try{
  const d=decodeProjectArchive((await next.capture({scope:targetScope,expectedActivationId:result.activationId},token)).text).data;
  assert.equal(d.project.researchQuestion,"Pregunta");assert.equal(d.workspace.confirmed.documents[0].blocks[0].payload.content[0].text,"Párrafo");
  assert.equal(d.academic.concepts[0].revisions[0].data.label,"Concepto");assert.equal(d.organization.journal[0].body,"Reflexión");
  assert.equal(d.notebook.readings[0].state.currentPage,3);assert.deepEqual(d.graph.noteBoards[0].position,{x:12,y:30});
  assert.notEqual(d.notebook.notes[0].id,"n");assert.equal((await inspect(target)).status,"paused");
  assert.equal((await next.restore(cmd,token)).writeCount,0);
 }finally{await next.close();}
 assert.equal((await port.capture(request,token)).text,before.text);
});
test("lost restore acknowledgement reconciles same operation without duplicate data",async()=>{
 await seed();const a=await port.capture(request,token),cmd=restoration(a.text);
 const lost=createProjectArchiveEmulator(projectId,{afterRestoreCommit:()=>{throw Error("lost fixture ACK");}});
 try{await assert.rejects(lost.restore(cmd,token),{code:"ACK_UNKNOWN"});}finally{await lost.close();}
 const r=await port.restore(cmd,token);assert.equal(r.replayed,true);assert.equal(r.writeCount,0);
 await assert.rejects(port.restore({...cmd,title:"Otro título"},token),{code:"CONFLICT"});
});
test("restore refuses existing root, orphan descendant and destination/account fences without creating root",async()=>{
 for(const path of [target,[...target,"unexpected","missing-parent","nested","orphan"],["workspaceAccountLifecycle","alice"],[...u,"workspaceLifecycle","project-restored"]]){
  await seed();const a=await port.capture(request,token);
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...path),{sentinel:true}));
  await assert.rejects(port.restore(restoration(a.text),token),e=>["CONFLICT","NOT_FOUND"].includes(e.code));
  assert.deepEqual(await inspect(target),path===target?{sentinel:true}:null);
  assert.equal((await inspect(path)).sentinel,true);
 }
});
test("restore refuses account bibliography collision including absent archive bibliography",async()=>{
 await seed();const a=await port.capture(request,token),cmd=restoration(a.text);
 const hash=v=>createHash("sha256").update(JSON.stringify(v)).digest("hex"),identity=hash(["alice","restored","restore-op"]);
 const collision=[...u,"workBibliographies","r-"+hash([identity,"workProject","w"])];
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...collision),{sentinel:true}));
 await assert.rejects(port.restore(cmd,token),{code:"CONFLICT"});
 assert.equal(await inspect(target),null);assert.equal((await inspect(collision)).sentinel,true);
 await assert.rejects(port.restore({...cmd,confirmed:false},token),{code:"INVALID"});
 await assert.rejects(port.restore(cmd,"wrong"),{code:"UNAUTHENTICATED"});
});
test("writing session connects the existing capture and restore SDK port through an injected isolated capability",async()=>{
 await seed();let i=0;
 const session=createDurableProjectWritingSession({port:port.bindWritingPort(token),signal:new AbortController().signal,recovery:createDurableRestoreRecovery("alice"),
  actor:{uid:"alice",emailVerified:true},sourceRequest:request,allocateId:()=>"preview-"+(++i),allocateProjectId:()=>"restored-ui",allocateOperationId:()=>"ui-op"});
 try{
  const a=await session.capture(),review=session.prepare(a.text,"Copia UI");
  assert.equal(review.scope.projectId,"restored-ui");assert.equal(await inspect([...u,"projects","restored-ui"]),null);
  const result=await session.confirm({confirmed:true});assert.equal(result.scope.projectId,"restored-ui");assert.equal((await inspect([...u,"projects","restored-ui"])).status,"paused");
 }finally{session.close();}
});
test("archive demo identities isolate equal project IDs and reject the other account credential",async()=>{
 await seed();await seed("bob",false);
 assert.throws(()=>createProjectArchiveEmulator(projectId,{fixtureUid:"mallory"}));
 const bob=createProjectArchiveEmulator(projectId,{fixtureUid:"bob"}),bobToken="verified-bob-fixture";
 try{
  assert.throws(()=>port.bindWritingPort(bobToken),{code:"UNAUTHENTICATED"});
  assert.throws(()=>bob.bindWritingPort(token),{code:"UNAUTHENTICATED"});
  assert.equal(bob.bindWritingPort(bobToken).ownerUid,"bob");
  const aliceArchive=await port.capture(request,token),bobArchive=await bob.capture(request,bobToken);
  assert.equal(decodeProjectArchive(aliceArchive.text).data.project.researchQuestion,"Pregunta");
  assert.equal(decodeProjectArchive(bobArchive.text).data.project.researchQuestion,"Pregunta privada Bob");
  assert.ok(!aliceArchive.text.includes("Pregunta privada Bob"));
  for(const [adapter,wrong] of [[port,bobToken],[bob,token]]){
   await assert.rejects(adapter.capture(request,wrong),{code:"UNAUTHENTICATED"});
   await assert.rejects(adapter.restore(restoration(aliceArchive.text),wrong),{code:"UNAUTHENTICATED"});
  }
  const bobTarget=["users","bob","projects","restored"];
  assert.equal(await inspect(target),null);assert.equal(await inspect(bobTarget),null);
  const ar=await port.restore(restoration(aliceArchive.text),token);
  assert.equal(await inspect(bobTarget),null);
  const br=await bob.restore(restoration(bobArchive.text),bobToken);
  assert.notEqual(ar.activationId,br.activationId);
  assert.equal(decodeProjectArchive((await port.capture({scope:targetScope,expectedActivationId:ar.activationId},token)).text).data.project.researchQuestion,"Pregunta");
  assert.equal(decodeProjectArchive((await bob.capture({scope:targetScope,expectedActivationId:br.activationId},bobToken)).text).data.project.researchQuestion,"Pregunta privada Bob");
  assert.equal((await port.capture(request,token)).text,aliceArchive.text);
  assert.equal((await bob.capture(request,bobToken)).text,bobArchive.text);
 }finally{await bob.close();}
});
test("retired restore reconciles root marker in a fresh session without archive or another write",async()=>{
 await seed();await seed("bob",false);
 const recovery=createDurableRestoreRecovery("alice"),life=new AbortController();
 const lost=createProjectArchiveEmulator(projectId,{afterRestoreCommit:()=>{life.abort();throw Error("lost ACK");}});
 let i=0;
 const opts={actor:{uid:"alice",emailVerified:true},sourceRequest:request,recovery,
  allocateId:()=>"preview-"+(++i),allocateProjectId:()=>"restored-ui",allocateOperationId:()=>"ui-op"};
 const s=createDurableProjectWritingSession({...opts,port:lost.bindWritingPort(token),signal:life.signal});
 const bob=createProjectArchiveEmulator(projectId,{fixtureUid:"bob"});
 try{
  const archive=await s.capture();s.prepare(archive.text,"Private title");
  await assert.rejects(s.confirm({confirmed:true}),{code:"SESSION_ENDED"});
  const pending=recovery.pending;
  assert.deepEqual(pending,{scope:{scopeKind:"project",projectId:"restored-ui"},operationId:"ui-op"});
  assert.equal((await bob.inspectRestore(pending,"verified-bob-fixture")).status,"unknown");
  await assert.rejects(port.inspectRestore(pending,"verified-bob-fixture"),{code:"UNAUTHENTICATED"});
  const path=[...u,"projects","restored-ui"],before=await inspect(path);
  assert.equal(before.status,"paused");
  const fresh=createDurableProjectWritingSession({...opts,port:port.bindWritingPort(token),signal:new AbortController().signal});
  try{
   assert.equal(fresh.state,"recovery");
   assert.equal((await fresh.reconcile()).status,"commitObserved");
   assert.equal(recovery.pending,null);assert.equal(fresh.state,"idle");
   assert.deepEqual(await inspect(path),before);
  }finally{fresh.close();}
 }finally{s.close();await lost.close();await bob.close();}
});
test("archive operation activity counts capture, atomic restore, replay and marker lookup without private payloads",async()=>{
 await seed();
 const a=await port.capture(request,token),m=a.activity;
 assert.equal(m.transactionAttempts,1);
 assert.equal(m.pointReadRequests,5);assert.equal(m.queryRequests,16);
 assert.equal(m.queryDocuments,11);assert.equal(m.queryReadFloor,18);
 assert.equal(m.estimatedDocumentReads,23);assert.equal(m.metadataRequests,0);assert.equal(m.stagedCreates,0);
 assert.equal(m.billingMeasured,false);
 const cmd=restoration(a.text),r=await port.restore(cmd,token),w=r.activity.transaction;
 assert.equal(w.transactionAttempts,1);assert.equal(w.queryRequests,16);
 assert.equal(w.stagedCreates,r.writeCount);assert.ok(w.metadataRequests>=2);
 assert.ok(w.pointReadRequests>=4+r.writeCount-1);
 assert.equal(w.billingMeasured,false);
 assert.equal(r.activity.readback.stagedCreates,0);assert.equal(r.activity.readback.queryRequests,16);
 const again=await port.restore(cmd,token);
 assert.equal(again.replayed,true);assert.equal(again.writeCount,0);
 assert.equal(again.activity.transaction.pointReadRequests,4);
 assert.equal(again.activity.transaction.queryRequests,0);assert.equal(again.activity.transaction.metadataRequests,0);
 assert.equal(again.activity.transaction.stagedCreates,0);assert.equal(again.activity.readback.queryRequests,16);
 const check=await port.inspectRestore({scope:cmd.scope,operationId:cmd.operationId},token);
 assert.equal(check.status,"commitObserved");assert.deepEqual(check.activity,{transactionAttempts:1,pointReadRequests:4,queryRequests:0,queryDocuments:0,queryReadFloor:0,metadataRequests:0,stagedCreates:0,estimatedDocumentReads:4,billingMeasured:false});
 for(const metric of [m,w,r.activity.readback,again.activity.transaction,check.activity]){
  assert.ok(Object.values(metric).every(v=>typeof v==="number"||typeof v==="boolean"));
 }
});
test("restore markers are service-owned while legacy project metadata remains editable",async()=>{
 await seed();const a=await port.capture(request,token),cmd=restoration(a.text);
 const result=await port.restore(cmd,token),before=await inspect(target);
 assert.ok(before.workspaceActivatedAt instanceof Timestamp);
 const targetRef=doc(owner,...target),sourceRef=doc(owner,...p);
 for(const key of ["workspaceRestoreDigest","workspaceRestoreOperationId"]){
  await assertFails(updateDoc(targetRef,{[key]:"forged"}));
  await assertFails(updateDoc(targetRef,{[key]:deleteField()}));
  await assertFails(updateDoc(sourceRef,{[key]:"forged"}));
  await assertFails(setDoc(doc(owner,...u,"projects","forged"),{title:"Legacy",status:"active",[key]:"forged"}));
 }
 await assertSucceeds(updateDoc(targetRef,{description:"Legacy edit"}));
 const after=await inspect(target);
 assert.equal(after.workspaceRestoreDigest,before.workspaceRestoreDigest);
 assert.equal(after.workspaceRestoreOperationId,before.workspaceRestoreOperationId);
 assert.equal((await port.inspectRestore({scope:cmd.scope,operationId:cmd.operationId},token)).status,"commitObserved");
 assert.equal(after.workspaceActivationId,result.activationId);
});
test.after(async()=>{await port.close();await env.cleanup();});
