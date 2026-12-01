import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc} from "firebase/firestore";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw new Error("Local emulator required");
const root=new URL("../../../",import.meta.url);
const rules=await readFile(new URL("firestore.rules",root),"utf8");
const env=await initializeTestEnvironment({projectId:"demo-private-notebook",firestore:{rules}});
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const outsider=env.authenticatedContext("bob",{email_verified:true}).firestore();
const unverified=env.authenticatedContext("alice",{email_verified:false}).firestore();
const anonymous=env.unauthenticatedContext().firestore();
const base=["users","alice","projects","p"];
const path=(db,...parts)=>doc(db,...base,...parts);
globalThis.__notebookEmulatorClient={auth:{currentUser:{uid:"alice",emailVerified:true}},db:owner};
const clientUrl="data:text/javascript,"+encodeURIComponent("export const {auth,db}=globalThis.__notebookEmulatorClient;export const firebaseReady=()=>true;");
async function actual(name){
 const url=new URL("js/"+name,root);
 let source=await readFile(url,"utf8");
 source=source.replace(/from "(https:\/\/www\.gstatic\.com\/firebasejs\/[^"]+\/firebase-firestore\.js)"/g,()=> 'from "'+import.meta.resolve("firebase/firestore")+'"');
 source=source.replace(/from "(\.\/[^"]+)"/g,(_,p)=>'from "'+(p==="./firebase-client.js"?clientUrl:new URL(p,url).href)+'"');
 return import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
}
const api=await actual("research-notes-store.js");
const data=await actual("user-data.js");
const input={type:"quote",title:"Idea",body:"  Texto literal\nsegunda línea  ",locator:{type:"page",value:"7"}};
test("verified owner only: get, list, create, update and delete in all notebook collections",async()=>{
 await env.clearFirestore();
 await assertSucceeds(setDoc(path(owner),{title:"Proyecto"}));
 for(const kind of ["notes","noteLinks","noteBoards"]){
   await assertSucceeds(setDoc(path(owner,kind,"a"),{secret:"privado"}));
   for(const db of [outsider,unverified,anonymous]){
     await assertFails(getDoc(path(db,kind,"a")));
     await assertFails(getDocs(collection(db,...base,kind)));
     await assertFails(setDoc(path(db,kind,"b"),{secret:"intrusión"}));
     await assertFails(updateDoc(path(db,kind,"a"),{secret:"intrusión"}));
     await assertFails(deleteDoc(path(db,kind,"a")));
   }
   assert.equal((await assertSucceeds(getDoc(path(owner,kind,"a")))).data().secret,"privado");
   await assertSucceeds(getDocs(collection(owner,...base,kind)));
   await assertSucceeds(updateDoc(path(owner,kind,"a"),{secret:"editado"}));
   await assertSucceeds(deleteDoc(path(owner,kind,"a")));
 }
 await assertFails(setDoc(doc(owner,"publicNotes","a"),{secret:"privado"}));
 await assertSucceeds(setDoc(doc(outsider,"users","bob","projects","p","notes","a"),{secret:"otra cuenta"}));
});
test("actual transactions: source, detached note, position, links, cleanup and project marker",async()=>{
 await env.clearFirestore();
 await setDoc(path(owner),{title:"P"});
 await setDoc(path(owner,"works","w"),{title:"Obra",authors:[{name:"Ana"}],year:2026});
 const a=await api.createResearchNote("alice","p","w",input);
 const b=await api.createResearchNote("alice","p","w",{...input,type:"idea"});
 assert.equal((await getDoc(path(owner,"notes",a))).data().body,input.body);
 await deleteDoc(path(owner,"works","w"));
 await api.updateResearchNote("alice","p",a,{...input,title:"Editado"});
 assert.equal((await getDoc(path(owner,"notes",a))).data().source.title,"Obra");
 await assert.rejects(api.createResearchNote("alice","p","w",input),/missing-project-or-work/);
 await api.saveResearchBoardPosition("alice","p",a,{x:50,y:80});
 assert.equal((await getDoc(path(owner,"noteBoards",a))).data().x,50);
 await api.saveResearchLink("alice","p",{fromId:a,toId:b,type:"affinity",description:"Relación"});
 assert.equal((await getDocs(collection(owner,...base,"noteLinks"))).size,1);
 await assert.rejects(api.saveResearchBoardPosition("alice","other",a,{x:0,y:0}),/missing-project-or-note/);
 await assert.rejects(api.createResearchNote("bob","p","w",input),/verified-owner-required/);
 await api.deleteResearchNote("alice","p",a);
 assert.equal((await getDoc(path(owner,"noteBoards",a))).exists(),false);
 assert.equal((await getDocs(collection(owner,...base,"noteLinks"))).size,0);
 assert.deepEqual((await getDoc(path(owner,"notes",b))).data().linkIds,[]);
 await updateDoc(path(owner),{deleting:true});
 await assert.rejects(api.updateResearchNote("alice","p",b,{...input,title:"No"}),/missing-project-or-note/);
 await assert.rejects(api.saveResearchBoardPosition("alice","p",b,{x:20,y:30}),/missing-project-or-note/);
 await data.deleteProject("alice","p");
 assert.equal((await getDoc(path(owner))).exists(),false);
 for(const kind of ["notes","noteLinks","noteBoards","works","authors","subprojects"])assert.equal((await getDocs(collection(owner,...base,kind))).size,0);
});
test("work bibliography is owner-only and independent from historical annotations",async()=>{
 await env.clearFirestore();
 await setDoc(path(owner),{title:"P"});
 await setDoc(path(owner,"works","w"),{title:"Obra",year:2020});
 const old=await api.createResearchNote("alice","p","w",input);
 const privateRef=doc(owner,"users","alice","workBibliographies","w");
 const value={edition:{year:2024,label:"Edición privada"},bibliography:{kind:"book",title:"Obra",authors:"García, A.",publisher:"Editorial"}};
 await data.saveWorkBibliography("alice","w",value);
 assert.equal((await getDoc(privateRef)).data().edition.year,2024);
 assert.equal((await getDoc(path(owner,"notes",old))).data().edition.year,null);
 await assertFails(getDoc(doc(outsider,"users","alice","workBibliographies","w")));
 await assertFails(getDocs(collection(unverified,"users","alice","workBibliographies")));
 await assertFails(setDoc(doc(anonymous,"users","alice","workBibliographies","w"),value));
 await assert.rejects(data.saveWorkBibliography("bob","w",value),/verified-owner-required/);
 await data.deleteProject("alice","p");
 assert.equal((await getDoc(privateRef)).exists(),true);
});
test.after(async()=>{delete globalThis.__notebookEmulatorClient;await env.cleanup();});
