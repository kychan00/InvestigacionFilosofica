import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {doc,collection,getDocFromServer,getDocsFromServer,setDoc,updateDoc,deleteDoc,serverTimestamp,writeBatch} from "firebase/firestore";

if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const normalRules=await readFile(new URL("../../../firestore.spark.rules",import.meta.url),"utf8");
const closedRules=await readFile(new URL("../../../firestore.spark.containment.rules",import.meta.url),"utf8");
const normal=await initializeTestEnvironment({projectId:"demo-workspace-containment-open",firestore:{rules:normalRules}});
const closed=await initializeTestEnvironment({projectId:"demo-workspace-containment-closed",firestore:{rules:closedRules}});
const uid="alice",claims={email_verified:true},user={uid,emailVerified:true};
const a=normal.authenticatedContext(uid,claims).firestore(),b=closed.authenticatedContext(uid,claims).firestore();
const project=["users",uid,"projects","p"],personal=["users",uid,"workspace","personal"],inactive=["users",uid,"projects","unactivated"];
const roots=[project,personal,inactive],kinds=["wsPages","wsBlocks","wsRevisions"];
const ref=(db,path,...parts)=>doc(db,...path,...parts);
const get=async(db,path,...parts)=>(await getDocFromServer(ref(db,path,...parts))).data();
const payload={content:[{text:"Contenido ficticio",marks:[{type:"bold"}]}]};
const moduleUrl=new URL("../../../js/workspace/application/spark-firestore-adapter.js",import.meta.url);
let source=await readFile(moduleUrl,"utf8");
source=source.replace('"https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js"',JSON.stringify(import.meta.resolve("firebase/firestore")));
source=source.replace(/from "(\.\/[^"]+)"/g,(_,p)=>"from "+JSON.stringify(new URL(p,moduleUrl).href));
assert.doesNotMatch(source,/gstatic/);
const {createSparkFirestoreSession}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const create={operationId:"create-p",expectedTreeRevision:1,intent:{kind:"create",id:"page-p",title:"Reflexión",parentPageId:null,beforeId:null,templateId:"free",icon:"page",blockIds:[]}};
const insert={operationId:"insert-p",pageId:"page-p",expectedStructureRevision:1,expectedRevisions:[],intent:{kind:"insert",newId:"block-p",type:"paragraph",beforeId:null}};
const save={operationId:"save-p",blockId:"block-p",expectedRevision:1,payload};
async function fresh({populated=true}={}){
 await normal.clearFirestore();await closed.clearFirestore();
 await assertSucceeds(setDoc(doc(a,"users",uid),{displayName:"Alice"}));
 for(const path of [project,inactive])await assertSucceeds(setDoc(ref(a,path),{title:"Proyecto ficticio",status:"active"}));
 if(populated)for(const scope of [{scopeKind:"project",projectId:"p"},{scopeKind:"personal"}]){
  const signal=new AbortController().signal;
  const s=createSparkFirestoreSession({db:a,user,scope,signal,isCurrent:()=>true});
  try{
   assert.equal((await s.activate("activate-p")).status,"activated");
   assert.equal((await s.mutateTree(create)).status,"confirmed");
   assert.equal((await s.mutateStructure(insert)).status,"confirmed");
   assert.equal((await s.saveBlock(save)).status,"confirmed");
  }finally{s.close();}
 }
}
// Capture the entire fixture inventory (roots and all three Workspace collections),
// including timestamps and checkpoint content. Capture outside the void callback.
async function snapshot(env){
 let rows;
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),result=[];
  for(const path of [["users",uid],...roots]){
   const s=await getDocFromServer(ref(db,path));
   if(s.exists())result.push([s.ref.path,s.data()]);
   if(path.length===4)for(const kind of kinds){
    const q=await getDocsFromServer(collection(db,...path,kind));
    for(const d of q.docs)result.push([d.ref.path,d.data()]);
   }
  }
  rows=result.sort((x,y)=>x[0].localeCompare(y[0]));
 });
 assert.ok(Array.isArray(rows));return rows;
}
async function mirror(){
 const rows=await snapshot(normal);
 await closed.clearFirestore();
 await closed.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore(),batch=writeBatch(db);
  for(const [path,data] of rows)batch.set(doc(db,path),data);
  await batch.commit();
 });
 assert.deepEqual(await snapshot(closed),rows);
 return rows;
}
// Each operation must be accepted by normal rules on the same pre-state.
// Only permission-denied is accepted by assertFails; no invalid-input false positives.
// No privileged writes after the attempted closed action before verification.
async function blocked(action){
 const before=await mirror();
 await assertSucceeds(action(a));
 await assertFails(action(b));
 assert.deepEqual(await snapshot(closed),before);
 assert.notDeepEqual(await snapshot(normal),before);
}
function activation(db,path){
 const stamp=serverTimestamp(),fields={workspaceSparkVersion:1,treeRevision:1,workspaceActivationId:"new-activation",workspaceActivatedAt:stamp,updatedAt:stamp};
 return path[2]==="workspace"?setDoc(ref(db,path),{...fields,schemaVersion:1,status:"active",createdAt:stamp}):updateDoc(ref(db,path),{...fields,workspaceVersion:1});
}
async function createPage(db,path){
 const root=await get(db,path),old=await get(db,path,"wsPages","page-p"),stamp=serverTimestamp(),batch=writeBatch(db);
 batch.update(ref(db,path),{treeRevision:root.treeRevision+1,lastTreeOperationId:"new-page-op",lastTreePageId:"new-page",updatedAt:stamp});
 batch.set(ref(db,path,"wsPages","new-page"),{title:"Nueva página",parentPageId:null,rank:old.rank+1,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],schemaVersion:1,structureRevision:1,createdAt:stamp,updatedAt:stamp});
 return batch.commit();
}
async function insertBlock(db,path){
 const p=await get(db,path,"wsPages","page-p"),old=await get(db,path,"wsBlocks","block-p"),stamp=serverTimestamp(),batch=writeBatch(db);
 batch.update(ref(db,path,"wsPages","page-p"),{structureRevision:p.structureRevision+1,lastStructureBlockId:"new-block",lastStructureOperationId:"new-insert",updatedAt:stamp});
 batch.set(ref(db,path,"wsBlocks","new-block"),{pageId:"page-p",rank:old.rank+1,status:"active",revision:1,schemaVersion:1,type:"paragraph",typeVersion:1,payload:{content:[]},lastOperationId:"new-insert",lastOperationKind:"structure",createdAt:stamp,updatedAt:stamp});
 return batch.commit();
}
async function saveBlock(db,path){
 const old=await get(db,path,"wsBlocks","block-p");
 return updateDoc(ref(db,path,"wsBlocks","block-p"),{payload:{content:[{text:"Otro texto"}]},revision:old.revision+1,lastOperationId:"new-save",lastOperationKind:"save",updatedAt:serverTimestamp()});
}
function checkpoint(old,op,reason,stamp){
 const {pageId,rank,status,revision,schemaVersion,type,typeVersion,payload}=old;
 const result={schemaVersion:1,targetType:"block",targetId:"block-p",pageId,baseRevision:revision,targetRevision:reason==="named"?revision:revision+1,reason,snapshot:{id:"block-p",pageId,rank,status,revision,schemaVersion,type,typeVersion,payload},createdAt:stamp,operationId:op};
 return reason==="named"?{...result,label:"Punto de control"}:result;
}
async function named(db,path){
 const old=await get(db,path,"wsBlocks","block-p");
 return setDoc(ref(db,path,"wsRevisions","new-named"),checkpoint(old,"new-named","named",serverTimestamp()));
}
async function structure(db,path,reason){
 const old=await get(db,path,"wsBlocks","block-p"),p=await get(db,path,"wsPages","page-p"),op="new-"+reason,stamp=serverTimestamp(),batch=writeBatch(db);
 batch.update(ref(db,path,"wsBlocks","block-p"),{status:reason==="archive"?"trashed":"active",revision:old.revision+1,lastOperationId:op,lastOperationKind:"structure",updatedAt:stamp});
 batch.update(ref(db,path,"wsPages","page-p"),{structureRevision:p.structureRevision+1,lastStructureBlockId:"block-p",lastStructureOperationId:op,updatedAt:stamp});
 batch.set(ref(db,path,"wsRevisions",op),checkpoint(old,op,reason,stamp));
 return batch.commit();
}

test("containment denies valid personal and project activation; roots and empty inventories preserved",async()=>{
 await fresh({populated:false});
 for(const path of [project,personal])await blocked(db=>activation(db,path));
});
test("containment denies valid atomic page and block creation in both scopes",async()=>{
 await fresh();
 for(const path of [project,personal]){
  await blocked(db=>createPage(db,path));
  await blocked(db=>insertBlock(db,path));
 }
});
test("containment denies saves, named checkpoints, archive and restore; immutable data and histories survive",async()=>{
 await fresh();
 for(const path of [project,personal]){
  await blocked(db=>saveBlock(db,path));
  await blocked(db=>named(db,path));
  await blocked(db=>structure(db,path,"archive"));
  await blocked(db=>structure(db,path,"restore"));
 }
 const before=await mirror();
 for(const path of [project,personal]){
  await assertFails(deleteDoc(ref(b,path)));
  for(const [kind,id] of [["wsPages","page-p"],["wsBlocks","block-p"],["wsRevisions","new-archive"]])await assertFails(deleteDoc(ref(b,path,kind,id)));
  await assertFails(updateDoc(ref(b,path,"wsRevisions","new-archive"),{reason:"named"}));
 }
 assert.deepEqual(await snapshot(closed),before);
});
test("containment preserves verified-owner document and query reads but denies foreign, unverified and anonymous access",async()=>{
 await fresh();
 for(const path of [project,personal])await assertSucceeds(structure(a,path,"archive"));
 const before=await mirror();
 const actors=[closed.authenticatedContext("bob",claims).firestore(),closed.authenticatedContext(uid,{email_verified:false}).firestore(),closed.unauthenticatedContext().firestore()];
 for(const path of [project,personal]){
  assert.deepEqual(await get(b,path),await get(a,path));
  for(const [kind,id] of [["wsPages","page-p"],["wsBlocks","block-p"],["wsRevisions","new-archive"]]){
   const visible=await assertSucceeds(getDocFromServer(ref(b,path,kind,id)));
   assert.ok(visible.exists());assert.deepEqual(visible.data(),await get(a,path,kind,id));
   const query=await assertSucceeds(getDocsFromServer(collection(b,...path,kind)));
   assert.ok(query.docs.some(d=>d.id===id));
   for(const actor of actors){
    await assertFails(getDocFromServer(ref(actor,path,kind,id)));
    await assertFails(getDocsFromServer(collection(actor,...path,kind)));
    await assertFails(updateDoc(ref(actor,path,kind,id),{intrusion:true}));
   }
  }
 }
 assert.deepEqual(await snapshot(closed),before);
});
test("containment preserves actual legacy profile, library, assignments, notes, board and links plus allowed paths",async()=>{
 await fresh();await mirror();
 const auth={currentUser:user};
 globalThis.__workspaceContainmentLegacy={auth,db:b};
 const clientUrl="data:text/javascript,"+encodeURIComponent("export const {auth,db}=globalThis.__workspaceContainmentLegacy;export const firebaseReady=()=>true;");
 async function actual(name){
  const url=new URL("../../../js/"+name,import.meta.url);
  let s=await readFile(url,"utf8");
  s=s.replace(/"https:\/\/www\.gstatic\.com\/firebasejs\/[^"]+\/firebase-firestore\.js"/g,JSON.stringify(import.meta.resolve("firebase/firestore")));
  s=s.replace(/from "(\.\/[^"]+)"/g,(_,p)=>"from "+JSON.stringify(p==="./firebase-client.js"?clientUrl:new URL(p,url).href));
  assert.doesNotMatch(s,/www\.gstatic\.com\/firebasejs\//);
  return import("data:text/javascript;base64,"+Buffer.from(s).toString("base64"));
 }
 const data=await actual("user-data.js"),notes=await actual("research-notes-store.js");
 const workspaceBefore=(await snapshot(closed)).filter(([p])=>p.includes("/ws"));
 const rootBefore=await get(b,project);
 await data.updateUserProfileDocument(uid,{displayName:"Alice actualizada",bio:"Fixture",institution:"Universidad",profileShell:"marginalia"});
 assert.equal((await data.getUserProfile(uid)).displayName,"Alice actualizada");
 await data.updateProject(uid,"p",{title:"Proyecto actualizado",researchQuestion:"Pregunta",status:"active"});
 const work={id:"fixture-work",title:"Obra ficticia",authors:[{name:"Autora ficticia"}],year:2020,privateOnly:true};
 const saved=await data.saveLibraryWork(uid,work,{privateOnly:true});
 const assigned=await data.attachWorkToProject(uid,"p",saved);
 const input={type:"quote",title:"Idea",body:"Texto literal",locator:{type:"page",value:"7"},edition:{label:"Edición consultada",year:2024}};
 const n1=await notes.createResearchNote(uid,"p",assigned.id,input),n2=await notes.createResearchNote(uid,"p",assigned.id,{...input,type:"idea",title:"Otra"});
 await notes.updateResearchNote(uid,"p",n1,{...input,title:"Revisión"});
 await notes.saveResearchBoardPosition(uid,"p",n1,{x:10,y:20});
 await notes.saveResearchLink(uid,"p",{fromId:n1,toId:n2,type:"affinity",description:"Relación"});
 assert.equal((await get(b,project,"notes",n1)).body,input.body);
 assert.equal((await getDocsFromServer(collection(b,...project,"noteLinks"))).size,1);
 assert.ok(await get(b,project,"noteBoards",n1));
 assert.ok(await data.getLibraryWork(uid,saved.id));
 // Exercise the remaining allowlisted legacy paths without broad historical suites.
 for(const path of [["users",uid,"workBibliographies","fixture"],["users",uid,"savedAuthors","fixture"],["users",uid,"authorIdentityDecisions","fixture"],[...project,"subprojects","fixture"],[...project,"authors","fixture"]]){
  await assertSucceeds(setDoc(ref(b,path),{title:"Fixture"}));
  await assertSucceeds(updateDoc(ref(b,path),{title:"Actualizado"}));
  assert.equal((await get(b,path)).title,"Actualizado");
  await assertSucceeds(deleteDoc(ref(b,path)));
  assert.equal(await get(b,path),undefined);
 }
 await assertFails(updateDoc(ref(b,project),{treeRevision:99}));
 await assertFails(updateDoc(ref(b,project,"works",assigned.id),{wsReading:{revision:1}}));
 const after=await get(b,project);
 assert.equal(after.title,"Proyecto actualizado");
 for(const key of ["workspaceVersion","workspaceSparkVersion","workspaceActivationId","treeRevision","lastTreeOperationId","lastTreePageId","workspaceActivatedAt"])assert.deepEqual(after[key],rootBefore[key]);
 assert.deepEqual((await snapshot(closed)).filter(([p])=>p.includes("/ws")),workspaceBefore);
});
test.after(async()=>{await Promise.all([normal.cleanup(),closed.cleanup()]);});
