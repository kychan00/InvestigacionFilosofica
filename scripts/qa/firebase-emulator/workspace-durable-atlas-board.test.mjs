import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment} from "@firebase/rules-unit-testing";
import {doc,setDoc,deleteDoc,updateDoc,getDocFromServer,Timestamp} from "firebase/firestore";
import {createAcademicPersistenceEmulator} from "./workspace-academic-emulator.mjs";
import {atlasNodeKey} from "../../../js/workspace/application/atlas-board-projection.js";
import {relationId} from "../../../js/research-notes-atlas-model.js";
const projectId="demo-workspace-academic-graph",token="verified-alice-fixture";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8")}});
const port=createAcademicPersistenceEmulator(projectId),uid="alice",scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},u=["users",uid],p=[...u,"projects","p"];
const db=env.authenticatedContext(uid,{email_verified:true}).firestore();
globalThis.__workspaceGraphLegacyFixture={db,auth:{currentUser:{uid,emailVerified:true}}};
const client="data:text/javascript,"+encodeURIComponent("export const {db,auth}=globalThis.__workspaceGraphLegacyFixture;export const firebaseReady=()=>true;");
const sourceUrl=new URL("../../../js/research-notes-store.js",import.meta.url);
let source=await readFile(sourceUrl,"utf8");
source=source.replace(/"https:\/\/www\.gstatic\.com\/firebasejs\/[^"]+\/firebase-firestore\.js"/g,JSON.stringify(import.meta.resolve("firebase/firestore")));
source=source.replace(/from "(\.\/[^"]+)"/g,(_,name)=>"from "+JSON.stringify(name==="./firebase-client.js"?client:new URL(name,sourceUrl).href));
if(source.includes("www.gstatic.com/firebasejs/"))throw Error("Unexpected remote SDK import");
const notes=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const ref=(kind,id)=>({kind,...scope,id});
async function seed(){
 await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
  const admin=ctx.firestore();
  await setDoc(doc(admin,...u),{});await setDoc(doc(admin,...p),{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta"});
  await setDoc(doc(admin,...p,"works","w"),{id:"w",title:"Obra ficticia"});
 });
 const input={type:"idea",title:"Nota QA",body:"dialéctica autonomía estética"};
 return [await notes.createResearchNote(uid,"p","w",input),await notes.createResearchNote(uid,"p","w",input)];
}
const op=(kind,id,data)=>({...request,kind,id,data,operationId:"create-"+kind+"-"+id,expectedRevision:0});
test("real legacy board and link writers are visible on independent combined graph reopen",async()=>{
 const [a,b]=await seed();
 await notes.saveResearchBoardPosition(uid,"p",a,{x:700,y:400});
 await notes.saveResearchLink(uid,"p",{fromId:a,toId:b,type:"comparison",description:"Declarada"});
 await port.revise(op("concept","c",{label:"Concepto",language:null,definitions:[],tags:[]}),token);
 await port.revise(op("position","s",{statement:"Posición",attribution:null,problemRef:null,evidenceRefs:[],links:[{id:"l",predicate:"supports",to:ref("concept","c"),evidenceRefs:[]}]}),token);
 const next=createAcademicPersistenceEmulator(projectId);
 try{
  const v=await next.readGraph(request,token);
  assert.deepEqual(v.board.positions.find(x=>x.key===atlasNodeKey(ref("note",a))).position,{x:700,y:400});
  assert.equal(v.atlas.edges.find(x=>x.id===relationId(a,b)).direction,"undirected");
  assert.equal(v.atlas.edges.find(x=>x.vocabulary==="academic").direction,"directed");
  await notes.deleteResearchLink(uid,"p",a,b);
  assert.equal((await next.readGraph(request,token)).board.edges.filter(x=>x.vocabulary==="legacy").length,0);
  await notes.deleteResearchNote(uid,"p",a);
  const after=await next.readGraph(request,token);assert.ok(!after.board.nodes.some(x=>x.ref.kind==="note"&&x.ref.id===a));assert.equal(after.board.edges.filter(x=>x.vocabulary==="academic").length,1);
 }finally{await next.close();}
});
test("inconsistent legacy link index or orphan coordinate is rejected without modifying records",async()=>{
 const [a,b]=await seed();await notes.saveResearchLink(uid,"p",{fromId:a,toId:b,type:"affinity"});
 await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),...p,"notes",a),{linkIds:[]}));
 await assert.rejects(port.readGraph(request,token),{code:"INVALID"});
 assert.equal((await getDocFromServer(doc(db,...p,"noteLinks",relationId(a,b)))).exists(),true);
 await env.withSecurityRulesDisabled(async ctx=>{await updateDoc(doc(ctx.firestore(),...p,"notes",a),{linkIds:[relationId(a,b)]});await setDoc(doc(ctx.firestore(),...p,"noteBoards","orphan"),{x:1,y:2});});
 await assert.rejects(port.readGraph(request,token),{code:"INVALID"});
});
test("combined graph honors both lifecycle fences",async()=>{
 for(const fence of [["workspaceAccountLifecycle",uid],[...u,"workspaceLifecycle","project-p"]]){
  await seed();await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...fence),{}));
  await assert.rejects(port.readGraph(request,token),{code:"NOT_FOUND"});
 }
});
test.after(async()=>{delete globalThis.__workspaceGraphLegacyFixture;await port.close();await env.cleanup();});
