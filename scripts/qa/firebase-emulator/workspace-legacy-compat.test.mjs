import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,serverTimestamp,deleteDoc,deleteField,writeBatch,Timestamp} from "firebase/firestore";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const root=new URL("../../../",import.meta.url);
const release=process.env.WORKSPACE_RELEASE_LEGACY==="1",spark=process.env.WORKSPACE_SPARK_LEGACY==="1";
const rules=await readFile(new URL(spark?"../../../firestore.spark.rules":release?"../../../server/workspace/firestore-release.rules":"./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId:spark?"demo-workspace-spark-legacy":release?"demo-workspace-release-legacy":"demo-workspace-legacy-compat",firestore:{rules}});
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const outsider=env.authenticatedContext("bob",{email_verified:true}).firestore();
const auth={currentUser:{uid:"alice",emailVerified:true}};
globalThis.__workspaceLegacyEmulatorClient={auth,db:owner};
const clientUrl="data:text/javascript,"+encodeURIComponent("export const {auth,db}=globalThis.__workspaceLegacyEmulatorClient;export const firebaseReady=()=>true;");
async function actual(name){
 const url=new URL("js/"+name,root);
 let source=await readFile(url,"utf8");
 // Replace static AND dynamic SDK imports, including the identity-decision batch.
 source=source.replace(/"https:\/\/www\.gstatic\.com\/firebasejs\/[^"]+\/firebase-firestore\.js"/g,JSON.stringify(import.meta.resolve("firebase/firestore")));
 source=source.replace(/from "(\.\/[^"]+)"/g,(_,p)=>"from "+JSON.stringify(p==="./firebase-client.js"?clientUrl:new URL(p,url).href));
 if(source.includes("www.gstatic.com/firebasejs/"))throw Error("Unexpected remote SDK import");
 return import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
}
const data=await actual("user-data.js"),notes=await actual("research-notes-store.js");
const {MAX_LINKS_PER_NOTE,relationId}=await import(new URL("js/research-notes-atlas-model.js",root).href);
const uid="alice",user=(...parts)=>doc(owner,"users",uid,...parts);
const project=(p,...parts)=>user("projects",p,...parts);
const children=(p,kind)=>collection(owner,"users",uid,"projects",p,kind);
const input={type:"quote",title:"Idea",body:"  Texto literal\nsegunda línea  ",locator:{type:"page",value:"7"},edition:{label:"Edición consultada",year:2024}};
const work={id:"fixture-work",title:"Obra ficticia",authors:[{name:"Autora ficticia"}],year:2020,privateOnly:true};
const author={name:"Autora ficticia",sourceId:"fixture-author"};
async function fresh(){
 await env.clearFirestore();auth.currentUser={uid,emailVerified:true};
 await data.ensureUserProfile({uid,displayName:"Alice",email:"alice@example.invalid",providerData:[]});
 return data.createProject(uid,{title:"Proyecto",researchQuestion:"Pregunta existente",status:"active"});
}
async function assign(p){return data.attachWorkToProject(uid,p,work);}
async function protect(p){
 await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),"users",uid,"projects",p),{workspaceVersion:1,treeRevision:1}));
}
test("real profile create/update/shell and project metadata remain compatible",async()=>{
 const p=await fresh();
 await data.updateUserProfileDocument(uid,{displayName:"Alice",bio:"Investigación",institution:"Universidad",profileShell:"marginalia"});
 await data.updateUserProfileShell(uid,"observatory");
 assert.equal((await data.getUserProfile(uid)).profileShell,"observatory");
 await data.updateProject(uid,p,{title:"Actualizado",researchQuestion:"Pregunta actualizada",status:"paused"});
 const actual=(await data.listUserProjects(uid)).find(x=>x.id===p);
 assert.equal(actual.researchQuestion,"Pregunta actualizada");assert.equal(actual.status,"paused");
});
test("real library and assignment writers preserve independent identities and bibliography",async()=>{
 const p=await fresh(),saved=await data.saveLibraryWork(uid,work,{privateOnly:true});
 const assigned=await data.attachWorkToProject(uid,p,saved);
 const sub=await data.createSubproject(uid,p,{title:"Lecturas"});
 await data.updateSubproject(uid,p,sub,{title:"Lecturas revisadas",status:"active"});
 await data.attachWorkToProject(uid,p,saved,{subprojectId:sub});
 await data.updateProjectWorkPresentation(uid,p,assigned.id,{cardStyle:"protrepsis"});
 await data.saveWorkBibliography(uid,saved.id,{edition:{label:"Edición privada",year:2024},bibliography:{kind:"book",title:work.title}});
 const a=(await data.getProjectWorkAssignments(uid,saved.id,[{id:p}])).get(p);
 assert.equal(a.cardStyle,"protrepsis");assert.equal(a.subprojectId,sub);
 await data.detachWorkFromProject(uid,p,saved.id);await data.deleteSubproject(uid,p,sub);
 assert.ok(await data.getLibraryWork(uid,saved.id));
 await data.deleteLibraryWork(uid,saved.id);
 assert.equal((await getDoc(user("workBibliographies",saved.id))).data().edition.year,2024);
});
test("real saved author, assignment and detach preserve canonical saved ID",async()=>{
 const p=await fresh(),id=await data.saveAuthor(uid,author),saved=await data.getSavedAuthor(uid,id);
 const assigned=await data.attachAuthorToProject(uid,p,saved);
 assert.equal(assigned.id,id);assert.ok((await data.getProjectAuthorAssignments(uid,id,[{id:p}])).has(p));
 await data.detachAuthorFromProject(uid,p,id);assert.ok(await data.getSavedAuthor(uid,id));
 await data.deleteSavedAuthor(uid,id);assert.equal(await data.getSavedAuthor(uid,id),null);
});
test("real identity ledger single and 450-entry batch remain allowed",async()=>{
 await fresh();
 await data.saveAuthorIdentityDecision(uid,{leftName:"Autor A",rightName:"Autor B",same:true,canonicalName:"Autor A"});
 const decisions=Array.from({length:450},(_,i)=>({leftName:"Nombre "+i,rightName:"Variante "+i,same:true,canonicalName:"Nombre "+i}));
 await data.saveAuthorIdentityDecisions(uid,decisions);
 assert.equal((await getDocs(collection(owner,"users",uid,"authorIdentityDecisions"))).size,451);
 await assertFails(setDoc(doc(outsider,"users",uid,"authorIdentityDecisions","foreign"),{same:true}));
});
test("real notes preserve source and verbatim quote after work detach; board and link cleanup atomic",async()=>{
 const p=await fresh(),w=await assign(p);
 const a=await notes.createResearchNote(uid,p,w.id,input),b=await notes.createResearchNote(uid,p,w.id,{...input,type:"idea"});
 await data.detachWorkFromProject(uid,p,w.id);
 await notes.updateResearchNote(uid,p,a,{...input,title:"Editado"});
 const stored=(await getDoc(project(p,"notes",a))).data();
 assert.equal(stored.body,input.body);assert.equal(stored.source.title,work.title);assert.equal(stored.edition.year,2024);
 await notes.saveResearchBoardPosition(uid,p,a,{x:10,y:20});
 await notes.saveResearchLink(uid,p,{fromId:a,toId:b,type:"affinity",description:"Relación"});
 assert.equal((await getDoc(project(p,"noteLinks",relationId(a,b)))).exists(),true);
 await notes.deleteResearchLink(uid,p,a,b);
 assert.deepEqual((await getDoc(project(p,"notes",a))).data().linkIds,[]);
 await notes.saveResearchLink(uid,p,{fromId:a,toId:b,type:"contradiction",description:"Otra"});
 await notes.deleteResearchNote(uid,p,a);
 assert.equal((await getDoc(project(p,"notes",a))).exists(),false);
 assert.equal((await getDoc(project(p,"noteBoards",a))).exists(),false);
 assert.equal((await getDocs(children(p,"noteLinks"))).size,0);
 assert.deepEqual((await getDoc(project(p,"notes",b))).data().linkIds,[]);
});
test("compatibility gate: maximum-degree real note deletion remains atomic",async()=>{
 const p=await fresh(),w=await assign(p),center=await notes.createResearchNote(uid,p,w.id,input),neighbors=[];
 await notes.saveResearchBoardPosition(uid,p,center,{x:1,y:2});
 for(let i=0;i<MAX_LINKS_PER_NOTE;i++){
  const n=await notes.createResearchNote(uid,p,w.id,{...input,type:"idea",title:"Vecino "+i});
  neighbors.push(n);await notes.saveResearchLink(uid,p,{fromId:center,toId:n,type:"affinity",description:"Fixture"});
 }
 assert.equal((await getDoc(project(p,"notes",center))).data().linkIds.length,MAX_LINKS_PER_NOTE);
 try{await notes.deleteResearchNote(uid,p,center);}
 catch(error){
  // A denied transaction must leave all content unchanged. Still fail the gate:
  // do not accept an atomic rejection as legacy compatibility.
  assert.equal((await getDoc(project(p,"notes",center))).exists(),true);
  assert.equal((await getDoc(project(p,"noteBoards",center))).exists(),true);
  assert.equal((await getDocs(children(p,"noteLinks"))).size,MAX_LINKS_PER_NOTE);
  for(const n of neighbors)assert.deepEqual((await getDoc(project(p,"notes",n))).data().linkIds,[relationId(center,n)]);
  throw error;
 }
 assert.equal((await getDoc(project(p,"notes",center))).exists(),false);
 assert.equal((await getDoc(project(p,"noteBoards",center))).exists(),false);
 assert.equal((await getDocs(children(p,"noteLinks"))).size,0);
 for(const n of neighbors)assert.deepEqual((await getDoc(project(p,"notes",n))).data().linkIds,[]);
});
test("real legacy deleteProject stops before sweep when workspace marker exists",async()=>{
 const p=await fresh(),w=await assign(p),n=await notes.createResearchNote(uid,p,w.id,input);
 await protect(p);
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"users",uid,"projects",p,"wsPages","a"),{fixture:true}));
 await assert.rejects(data.deleteProject(uid,p),e=>e.code==="permission-denied");
 assert.equal((await getDoc(project(p))).data().workspaceVersion,1);
 assert.equal((await getDoc(project(p,"works",w.id))).exists(),true);
 assert.equal((await getDoc(project(p,"notes",n))).exists(),true);
 if(release){
  await assertFails(getDoc(project(p,"wsPages","a")));
  await env.withSecurityRulesDisabled(async ctx=>assert.equal((await getDoc(doc(ctx.firestore(),"users",uid,"projects",p,"wsPages","a"))).exists(),true));
 }else assert.equal((await getDoc(project(p,"wsPages","a"))).exists(),true);
});
test("real legacy deleteProject sweeps unmarked project but keeps library",async()=>{
 const p=await fresh(),saved=await data.saveLibraryWork(uid,work,{privateOnly:true}),w=await data.attachWorkToProject(uid,p,saved);
 await data.createSubproject(uid,p,{title:"Lecturas"});
 await data.attachAuthorToProject(uid,p,author);
 const a=await notes.createResearchNote(uid,p,w.id,input),b=await notes.createResearchNote(uid,p,w.id,{...input,type:"idea"});
 await notes.saveResearchBoardPosition(uid,p,a,{x:10,y:20});
 await notes.saveResearchLink(uid,p,{fromId:a,toId:b,type:"affinity"});
 await data.deleteProject(uid,p);
 assert.equal((await getDoc(project(p))).exists(),false);
 for(const kind of ["subprojects","works","authors","notes","noteBoards","noteLinks"])assert.equal((await getDocs(children(p,kind))).size,0);
 assert.ok(await data.getLibraryWork(uid,saved.id));
});
test("deleting marker blocks late real legacy writes and permits retry",async()=>{
 const p=await fresh(),w=await assign(p),a=await notes.createResearchNote(uid,p,w.id,input);
 await updateDoc(project(p),{deleting:true,updatedAt:serverTimestamp()});
 await assert.rejects(data.createSubproject(uid,p,{title:"No"}),e=>e.code==="permission-denied");
 await assert.rejects(data.attachAuthorToProject(uid,p,author),e=>e.code==="permission-denied");
 await assert.rejects(notes.updateResearchNote(uid,p,a,input),/missing-project-or-note/);
 await assert.rejects(notes.saveResearchBoardPosition(uid,p,a,{x:1,y:2}),/missing-project-or-note/);
 await data.deleteProject(uid,p);assert.equal((await getDoc(project(p))).exists(),false);
});
test("protected project retains real legacy edit and note access without changing workspace marker",async()=>{
 const p=await fresh(),w=await assign(p);await protect(p);
 await data.updateProject(uid,p,{title:"Nuevo título",status:"archived",researchQuestion:"Pregunta"});
 const a=await notes.createResearchNote(uid,p,w.id,input);
 await notes.updateResearchNote(uid,p,a,{...input,title:"Revisión"});
 assert.equal((await getDoc(project(p,"notes",a))).data().title,"Revisión");
 assert.equal((await getDoc(project(p))).data().workspaceVersion,1);
 assert.equal((await getDoc(project(p))).data().treeRevision,1);
});

// 06B.2b: only privileged emulator fixtures seed wsReading.
const readingFixture=(epoch="fixture-epoch-000001",schemaVersion=1)=>({
 schemaVersion,assignmentEpoch:epoch,revision:1,
 state:{role:"primary",status:"reading",currentPage:7,totalPages:120},
 updatedAt:Timestamp.fromMillis(1700000000000)
});
async function seedReading(p,wid,record=readingFixture()){
 await env.withSecurityRulesDisabled(ctx=>updateDoc(doc(ctx.firestore(),"users",uid,"projects",p,"works",wid),{wsReading:record}));
}
async function readingAt(ref){return (await getDoc(ref)).data()?.wsReading;}
test("reading reservation: legacy create succeeds but client cannot initialize wsReading",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 assert.equal(await readingAt(r),undefined);
 await assertFails(setDoc(project(p,"works","forged"),{title:"Forged",wsReading:readingFixture()}));
 await assertFails(setDoc(project(p,"works","null-map"),{title:"Forged",wsReading:null}));
 await assertFails(setDoc(r,{wsReading:readingFixture()},{merge:true}));
 await assertFails(updateDoc(r,{wsReading:readingFixture()}));
 assert.equal(await readingAt(r),undefined);
});
test("reading reservation: real merge and presentation preserve known and future maps",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 const sub=await data.createSubproject(uid,p,{title:"Lecturas"});
 for(const version of [1,99]){
  const record=readingFixture("fixture-epoch-000001",version);
  if(version===99)record.futureField={preserve:true};
  await seedReading(p,w.id,record);
  const before=await readingAt(r);
  await data.attachWorkToProject(uid,p,{...w,wsReading:{forged:true}},{subprojectId:sub});
  await data.updateProjectWorkPresentation(uid,p,w.id,{cardStyle:"sincronia"});
  const after=(await getDoc(r)).data();
  assert.equal(after.subprojectId,sub);assert.equal(after.cardStyle,"sincronia");
  assert.deepEqual(after.wsReading,before);
 }
});
test("reading reservation: replace, delete, nested edit and apparently valid CAS all denied",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 await seedReading(p,w.id);
 const before=(await getDoc(r)).data();
 const {wsReading,...legacy}=before;
 await assertFails(setDoc(r,legacy));
 await assertFails(updateDoc(r,{wsReading:deleteField()}));
 await assertFails(updateDoc(r,{"wsReading.state.currentPage":8}));
 await assertFails(updateDoc(r,{"wsReading.schemaVersion":2}));
 await assertFails(updateDoc(r,{wsReading:{...wsReading,revision:2,state:{...wsReading.state,currentPage:8},updatedAt:serverTimestamp()}}));
 await assertFails(updateDoc(r,{title:"Mixed","wsReading.revision":2}));
 assert.deepEqual((await getDoc(r)).data(),before);
});
test("reading reservation: malformed and null maps remain untouched",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 for(const record of [null,{unknown:true}]){
  await seedReading(p,w.id,record);
  await data.updateProjectWorkPresentation(uid,p,w.id,{cardStyle:"thesis"});
  assert.deepEqual(await readingAt(r),record);
  await assertFails(updateDoc(r,{wsReading:deleteField()}));
  assert.deepEqual(await readingAt(r),record);
 }
});
test("reading reservation: outsider, unverified and anonymous cannot read or write works",async()=>{
 const p=await fresh(),w=await assign(p);
 await seedReading(p,w.id);
 const unverified=env.authenticatedContext(uid,{email_verified:false}).firestore();
 const anonymous=env.unauthenticatedContext().firestore();
 for(const db of [outsider,unverified,anonymous]){
  const r=doc(db,"users",uid,"projects",p,"works",w.id);
  await assertFails(getDoc(r));
  await assertFails(getDocs(collection(db,"users",uid,"projects",p,"works")));
  await assertFails(setDoc(doc(db,"users",uid,"projects",p,"works","new"),{title:"No"}));
  await assertFails(updateDoc(r,{title:"No"}));
  await assertFails(deleteDoc(r));
 }
 assert.equal((await readingAt(project(p,"works",w.id))).revision,1);
});
test("reading reservation: missing parent and atomic deleting transition block writes",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 await seedReading(p,w.id);
 const before=(await getDoc(r)).data();
 await assertFails(setDoc(project("missing-project","works","new"),{title:"No"}));
 const batch=writeBatch(owner);
 batch.update(project(p),{deleting:true,updatedAt:serverTimestamp()});
 batch.update(r,{title:"No"});
 await assertFails(batch.commit());
 assert.notEqual((await getDoc(project(p))).data().deleting,true);
 assert.deepEqual((await getDoc(r)).data(),before);
 await updateDoc(project(p),{deleting:true,updatedAt:serverTimestamp()});
 await assertFails(setDoc(project(p,"works","new"),{title:"No"}));
 await assertFails(updateDoc(r,{title:"No"}));
 await data.deleteProject(uid,p);
 assert.equal((await getDocs(children(p,"works"))).size,0);
 assert.equal((await getDoc(project(p))).exists(),false);
});
test("reading reservation: purging root and external lifecycle fences deny assignment mutations",async()=>{
 for(const fence of ["purging","account","project"]){
  const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
  await seedReading(p,w.id);
  await env.withSecurityRulesDisabled(ctx=>{
   const db=ctx.firestore();
   if(fence==="purging")return updateDoc(doc(db,"users",uid,"projects",p),{purging:true});
   if(fence==="account")return setDoc(doc(db,"workspaceAccountLifecycle",uid),{state:"purging"});
   return setDoc(doc(db,"users",uid,"workspaceLifecycle","project-"+p),{state:"purging"});
  });
  await assertFails(setDoc(project(p,"works","new"),{title:"No"}));
  await assertFails(updateDoc(r,{title:"No"}));
  await assertFails(deleteDoc(r));
  assert.equal((await readingAt(r)).revision,1);
 }
});
test("reading reservation: detach and recreate do not revive historical progress or notes",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 const n=await notes.createResearchNote(uid,p,w.id,input);
 const noteBefore=(await getDoc(project(p,"notes",n))).data();
 const old=readingFixture();
 await seedReading(p,w.id,old);
 await data.detachWorkFromProject(uid,p,w.id);
 assert.equal((await getDoc(r)).exists(),false);
 const recreated=await data.attachWorkToProject(uid,p,w);
 assert.equal(recreated.id,w.id);assert.equal(await readingAt(r),undefined);
 await assertFails(updateDoc(r,{wsReading:old}));
 await seedReading(p,w.id,readingFixture("fixture-epoch-000002"));
 await assertFails(updateDoc(r,{wsReading:{...old,revision:2}}));
 assert.equal((await readingAt(r)).assignmentEpoch,"fixture-epoch-000002");
 assert.deepEqual((await getDoc(project(p,"notes",n))).data(),noteBefore);
});
test("reading reservation: paused and archived permit legacy updates, not reading edits",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 await seedReading(p,w.id);
 const before=await readingAt(r);
 for(const status of ["paused","archived"]){
  await data.updateProject(uid,p,{title:"Proyecto",status});
  await data.updateProjectWorkPresentation(uid,p,w.id,{cardStyle:"protrepsis"});
  await assertFails(updateDoc(r,{"wsReading.state.currentPage":9}));
  assert.deepEqual(await readingAt(r),before);
 }
});
test("reading reservation: protected project cannot start legacy sweep of enrolled assignments",async()=>{
 const p=await fresh(),w=await assign(p),r=project(p,"works",w.id);
 await seedReading(p,w.id);await protect(p);
 const before=await readingAt(r);
 await assert.rejects(data.deleteProject(uid,p),e=>e.code==="permission-denied");
 assert.deepEqual(await readingAt(r),before);
 assert.equal((await getDoc(project(p))).data().workspaceVersion,1);
});

// Real APIs, not direct writes alone. Seed an active-looking root with a
// separate tombstone to ensure the denial comes from the scope/account fence.
async function writerFixture(){
 const p=await fresh(),saved=await data.saveLibraryWork(uid,work),w=await data.attachWorkToProject(uid,p,saved);
 const aid=await data.saveAuthor(uid,author),assigned=await data.attachAuthorToProject(uid,p,await data.getSavedAuthor(uid,aid));
 const sub=await data.createSubproject(uid,p,{title:"Lecturas"});
 const a=await notes.createResearchNote(uid,p,w.id,input),b=await notes.createResearchNote(uid,p,w.id,{...input,type:"idea"});
 await notes.saveResearchBoardPosition(uid,p,a,{x:10,y:20});
 await notes.saveResearchLink(uid,p,{fromId:a,toId:b,type:"affinity"});
 await data.saveWorkBibliography(uid,saved.id,{edition:{label:"Edición",year:2024},bibliography:{kind:"book",title:work.title}});
 await data.saveAuthorIdentityDecision(uid,{leftName:"Autor A",rightName:"Autor B",same:true,canonicalName:"Autor A"});
 return {p,saved,w,aid,assigned,sub,a,b};
}
async function scopedSnapshot(p){
 const out={root:(await getDoc(project(p))).data()};
 for(const kind of ["subprojects","works","authors","notes","noteBoards","noteLinks"]){
  out[kind]=(await getDocs(children(p,kind))).docs.map(d=>[d.id,d.data()]).sort((a,b)=>a[0].localeCompare(b[0]));
 }
 return out;
}
async function accountSnapshot(){
 const out={root:(await getDoc(user())).data()};
 for(const kind of ["library","workBibliographies","savedAuthors","authorIdentityDecisions","projects"]){
  out[kind]=(await getDocs(collection(owner,"users",uid,kind))).docs.map(d=>[d.id,d.data()]).sort((a,b)=>a[0].localeCompare(b[0]));
 }
 return out;
}
async function scopedWriters({p,w,assigned,sub,a,b}){
 const calls=[
  ()=>data.updateProject(uid,p,{title:"No",status:"active"}),
  ()=>data.deleteProject(uid,p),
  ()=>data.createSubproject(uid,p,{title:"No"}),
  ()=>data.updateSubproject(uid,p,sub,{title:"No"}),
  ()=>data.deleteSubproject(uid,p,sub),
  ()=>data.attachWorkToProject(uid,p,{...work,id:"new-work"}),
  ()=>data.updateProjectWorkPresentation(uid,p,w.id,{cardStyle:"protrepsis"}),
  ()=>data.detachWorkFromProject(uid,p,w.id),
  ()=>data.attachAuthorToProject(uid,p,{name:"Otro autor",sourceId:"new-author"}),
  ()=>data.detachAuthorFromProject(uid,p,assigned.id),
  ()=>notes.createResearchNote(uid,p,w.id,input),
  ()=>notes.updateResearchNote(uid,p,a,{...input,title:"No"}),
  ()=>notes.deleteResearchNote(uid,p,a),
  ()=>notes.saveResearchBoardPosition(uid,p,a,{x:30,y:40}),
  ()=>notes.saveResearchLink(uid,p,{fromId:a,toId:b,type:"contradiction"}),
  ()=>notes.deleteResearchLink(uid,p,a,b)
 ];
 for(const call of calls)await assert.rejects(call,e=>e.code==="permission-denied");
}
test("all real scoped legacy writers reject an active-looking project with a permanent scope fence",async()=>{
 const f=await writerFixture(),other=await data.createProject(uid,{title:"Other",status:"active"});
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"users",uid,"workspaceLifecycle","project-"+f.p),{state:"completed"}));
 const before=await scopedSnapshot(f.p);
 await scopedWriters(f);
 assert.deepEqual(await scopedSnapshot(f.p),before);
 await data.updateProject(uid,other,{title:"Other remains available",status:"active"});
 await data.saveLibraryWork(uid,{...work,id:"independent"});
 assert.equal((await getDoc(project(other))).data().title,"Other remains available");
});
test("all real account and scoped legacy writers reject a global fence without partial changes",async()=>{
 const f=await writerFixture();
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"workspaceAccountLifecycle",uid),{}));
 const before=await accountSnapshot(),scopeBefore=await scopedSnapshot(f.p);
 const calls=[
  ()=>data.ensureUserProfile({uid,displayName:"No",email:"no@example.invalid",providerData:[]}),
  ()=>data.updateUserProfileDocument(uid,{displayName:"No"}),
  ()=>data.updateUserProfileShell(uid,"territory"),
  ()=>data.createProject(uid,{title:"No",status:"active"}),
  ()=>data.saveLibraryWork(uid,{...work,id:"new-work"}),
  ()=>data.deleteLibraryWork(uid,f.saved.id),
  ()=>data.saveWorkBibliography(uid,f.saved.id,{edition:{label:"No",year:2020},bibliography:{kind:"book",title:"No"}}),
  ()=>data.saveAuthor(uid,{name:"No",sourceId:"new-author"}),
  ()=>data.deleteSavedAuthor(uid,f.aid),
  ()=>data.saveAuthorIdentityDecision(uid,{leftName:"Otro A",rightName:"Otro B",same:true,canonicalName:"Otro A"}),
  ()=>data.saveAuthorIdentityDecisions(uid,[{leftName:"Otro C",rightName:"Otro D",same:true,canonicalName:"Otro C"}])
 ];
 for(const call of calls)await assert.rejects(call,e=>e.code==="permission-denied");
 await scopedWriters(f);
 assert.deepEqual(await accountSnapshot(),before);
 assert.deepEqual(await scopedSnapshot(f.p),scopeBefore);
 await assertSucceeds(setDoc(doc(outsider,"users","bob","library","independent"),{title:"Other owner"}));
});
test.after(async()=>{delete globalThis.__workspaceLegacyEmulatorClient;await env.cleanup();});
