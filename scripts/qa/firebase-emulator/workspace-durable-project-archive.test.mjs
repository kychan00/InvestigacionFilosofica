import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment} from "@firebase/rules-unit-testing";
import {doc,setDoc,Timestamp,getDocFromServer} from "firebase/firestore";
import {createProjectArchiveEmulator} from "./workspace-project-archive-emulator.mjs";
import {decodeProjectArchive} from "../../../js/workspace/application/project-archive.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
const projectId="demo-workspace-archive-fixture",token="verified-alice-fixture";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8")}});
const port=createProjectArchiveEmulator(projectId),scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},u=["users","alice"],p=[...u,"projects","p"],t=Timestamp.fromMillis(1000);
const work={id:"w",title:"Obra ficticia",type:"book",authors:[{name:"Autor QA"}]};
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
async function seed(){
 await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),base={schemaVersion:1,activationId:"activation"};
  for(const [path,data] of [
   [u,{}],[p,{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta"}],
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
test.after(async()=>{await port.close();await env.cleanup();});
