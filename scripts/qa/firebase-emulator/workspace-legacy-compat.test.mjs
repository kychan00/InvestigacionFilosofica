import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,serverTimestamp} from "firebase/firestore";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const root=new URL("../../../",import.meta.url);
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId:"demo-workspace-legacy-compat",firestore:{rules}});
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
 assert.equal((await getDoc(project(p,"wsPages","a"))).exists(),true);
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
test.after(async()=>{delete globalThis.__workspaceLegacyEmulatorClient;await env.cleanup();});
