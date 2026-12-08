import test from "node:test";
import {createTrustedEmulator} from "./workspace-trusted-emulator.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,getDoc,getDocs,setDoc,updateDoc,deleteDoc,serverTimestamp,deleteField,writeBatch,Timestamp} from "firebase/firestore";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId:"demo-workspace-candidate",firestore:{rules}});
const trusted=createTrustedEmulator("demo-workspace-candidate");
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const outsider=env.authenticatedContext("bob",{email_verified:true}).firestore();
const unverified=env.authenticatedContext("alice",{email_verified:false}).firestore();
const anon=env.unauthenticatedContext().firestore();
const base=["users","alice","projects","p"],personal=["users","alice","workspace","personal"];
const at=(db,...parts)=>doc(db,...base,...parts);
const ts=Timestamp.fromMillis(1000);
const page=(parentPageId=null,status="active")=>({schemaVersion:1,title:"P",parentPageId,rank:1024,status,revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:ts,updatedAt:ts});
const block=(pageId="a",extra={})=>({schemaVersion:1,pageId,rank:1024,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Original"}]},lastOperationId:null,lastOperationKind:null,createdAt:ts,updatedAt:ts,...extra});
const save=(extra={})=>({payload:{content:[{text:"Nuevo"}]},revision:2,lastOperationId:"save-1",lastOperationKind:"save",updatedAt:serverTimestamp(),...extra});
async function seed({root={},pages={a:page()},blocks={b:block()},path=base}={}){
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,...path),{...(path===personal?{schemaVersion:1}:{workspaceVersion:1}),status:"active",treeRevision:1,...root});
  for(const [id,data] of Object.entries(pages))await setDoc(doc(db,...path,"wsPages",id),data);
  for(const [id,data] of Object.entries(blocks))await setDoc(doc(db,...path,"wsBlocks",id),data);
  await setDoc(doc(db,...path,"wsRevisions","h"),{fixture:true});
 });
}
test("verified owner reads known workspace collections; other identities cannot get or list or write",async()=>{
 await seed();
 for(const kind of ["wsPages","wsBlocks","wsRevisions"]){
  const id={wsPages:"a",wsBlocks:"b",wsRevisions:"h"}[kind];
  await assertSucceeds(getDoc(at(owner,kind,id)));await assertSucceeds(getDocs(collection(owner,...base,kind)));
  for(const db of [outsider,unverified,anon]){
   await assertFails(getDoc(at(db,kind,id)));await assertFails(getDocs(collection(db,...base,kind)));await assertFails(updateDoc(at(db,kind,id),{revision:2}));await assertFails(deleteDoc(at(db,kind,id)));
  }
 }
});
test("unknown nested collections and arbitrary depth denied even to owner",async()=>{
 await seed();
 for(const path of [[...base,"wsConcepts","x"],[...base,"unknown","x"],[...base,"wsPages","a","hidden","x"],["users","alice","unexpected","x"]]){
  await assertFails(getDoc(doc(owner,...path)));await assertFails(setDoc(doc(owner,...path),{secret:"x"}));
 }
});
test("legacy profile merge and known user collections remain permitted",async()=>{
 await env.clearFirestore();
 const profile=doc(owner,"users","alice");await assertSucceeds(setDoc(profile,{displayName:"Alice"}));await assertSucceeds(setDoc(profile,{profileShell:"territory"},{merge:true}));
 for(const kind of ["library","workBibliographies","savedAuthors","authorIdentityDecisions"]){
  const ref=doc(owner,"users","alice",kind,"x");await assertSucceeds(setDoc(ref,{title:"Legacy"}));await assertSucceeds(updateDoc(ref,{title:"Editado"}));await assertSucceeds(getDoc(ref));await assertSucceeds(getDocs(collection(owner,"users","alice",kind)));await assertSucceeds(deleteDoc(ref));
 }
 await assertFails(deleteDoc(profile));
});
test("legacy project create edit pause archive and sweep remain possible",async()=>{
 await env.clearFirestore();
 await assertSucceeds(setDoc(at(owner),{title:"Legacy",status:"active"}));
 for(const kind of ["subprojects","works","authors","notes","noteBoards","noteLinks"]){await assertSucceeds(setDoc(at(owner,kind,"x"),{title:"Legacy"}));}
 await assertSucceeds(updateDoc(at(owner),{status:"paused"}));await assertSucceeds(updateDoc(at(owner,"notes","x"),{title:"Editado"}));
 await assertSucceeds(updateDoc(at(owner),{status:"archived"}));await assertSucceeds(updateDoc(at(owner),{deleting:true,updatedAt:serverTimestamp()}));
 await assertFails(updateDoc(at(owner),{deleting:false}));await assertFails(setDoc(at(owner,"works","new"),{title:"No"}));
 for(const kind of ["subprojects","works","authors","notes","noteBoards","noteLinks"]){await assertSucceeds(deleteDoc(at(owner,kind,"x")));}
 await assertSucceeds(deleteDoc(at(owner)));await assertSucceeds(getDocs(collection(owner,...base,"notes")));
});
test("protected project rejects legacy deleting, marker removal and direct delete",async()=>{
 await seed();await assertSucceeds(updateDoc(at(owner),{title:"Nuevo"}));
 for(const patch of [{deleting:true},{workspaceVersion:deleteField()},{workspaceVersion:2},{treeRevision:2},{purging:true}])await assertFails(updateDoc(at(owner),patch));
 await assertFails(deleteDoc(at(owner)));
});
test("client cannot activate a new workspace root",async()=>{
 await env.clearFirestore();await assertSucceeds(setDoc(at(owner),{title:"Legacy",status:"active"}));
 await assertFails(updateDoc(at(owner),{workspaceVersion:1,treeRevision:1}));await assertFails(setDoc(doc(owner,...personal),{schemaVersion:1,status:"active",treeRevision:1}));
 await assertFails(setDoc(at(owner,"wsPages","a"),page()));
});
test("ordinary save allowed only on existing supported block and increments revision",async()=>{
 await seed();await assertSucceeds(updateDoc(at(owner,"wsBlocks","b"),save()));
 assert.equal((await getDoc(at(owner,"wsBlocks","b"))).data().revision,2);
 await assertFails(updateDoc(at(owner,"wsBlocks","b"),save({revision:3})));
 await assertFails(updateDoc(at(owner,"wsBlocks","b"),save({revision:4,lastOperationId:"other"})));
});
test("ordinary save denies forged immutable metadata and invalid top-level payload",async()=>{
 await seed();
 for(const patch of [{pageId:"other"},{rank:10},{status:"trashed"},{type:"heading"},{typeVersion:2},{schemaVersion:2},{createdAt:serverTimestamp()},{updatedAt:ts},{lastOperationKind:"structure"},{uid:"bob"},{payload:{content:[],semanticRole:"hypothesis"}},{payload:{content:"not-list"}},{payload:{content:[],extra:true}}])await assertFails(updateDoc(at(owner,"wsBlocks","b"),save(patch)));
});
test("archived and paused projects remain readable but not writable",async()=>{
 for(const status of ["archived","paused"]){await seed({root:{status}});await assertSucceeds(getDoc(at(owner,"wsBlocks","b")));await assertFails(updateDoc(at(owner,"wsBlocks","b"),save()));}
});
test("deleting or purging root denies workspace and legacy changes",async()=>{
 for(const root of [{deleting:true},{purging:true}]){await seed({root});await assertFails(getDoc(at(owner,"wsBlocks","b")));await assertFails(updateDoc(at(owner,"wsBlocks","b"),save()));await assertFails(setDoc(at(owner,"notes","new"),{title:"No"}));}
});
test("ancestor archived, missing or cyclic denies save",async()=>{
 for(const pages of [{a:page("parent"),parent:page(null,"trashed")},{a:page("missing")},{a:page("a")}]){await seed({pages});await assertFails(updateDoc(at(owner,"wsBlocks","b"),save()));}
});
test("eight levels allowed by trusted SDK transaction, ninth denied; direct nested save denied",async()=>{
 for(const count of [8,9]){
  const pages=Object.fromEntries(Array.from({length:count},(_,i)=>["p"+i,page(i===0?null:"p"+(i-1))]));
  await seed({pages,blocks:{b:block("p"+(count-1))}});
  await assertFails(updateDoc(at(owner,"wsBlocks","b"),save()));
  const result=trusted.execute("save",{scopeKind:"project",projectId:"p"},{operationId:"save-1",blockId:"b",pageId:"p"+(count-1),expectedRevision:1,payload:{content:[{text:"Nuevo"}]}});
  if(count===8){const receipt=await result;assert.equal(receipt.blockRevision,2);assert.equal((await getDoc(at(owner,"wsBlocks","b"))).data().payload.content[0].text,"Nuevo");}
  else {await assert.rejects(result);assert.equal((await getDoc(at(owner,"wsBlocks","b"))).data().revision,1);}
 }
});
test("same atomic request cannot archive project and save block",async()=>{
 await seed();const batch=writeBatch(owner);batch.update(at(owner),{status:"archived"});batch.update(at(owner,"wsBlocks","b"),save());await assertFails(batch.commit());
});
test("atomic citations and unknown block versions read only",async()=>{
 for(const extra of [{type:"citationRef",payload:{literal:"Captured"}},{typeVersion:2}]){await seed({blocks:{b:block("a",extra)}});await assertSucceeds(getDoc(at(owner,"wsBlocks","b")));await assertFails(updateDoc(at(owner,"wsBlocks","b"),save()));}
});
test("structural creation deletion and checkpoint mutation still denied",async()=>{
 await seed();await assertFails(setDoc(at(owner,"wsBlocks","new"),block()));await assertFails(deleteDoc(at(owner,"wsBlocks","b")));await assertFails(updateDoc(at(owner,"wsPages","a"),{title:"New"}));await assertFails(setDoc(at(owner,"wsRevisions","new"),{fixture:true}));await assertFails(updateDoc(at(owner,"wsRevisions","h"),{fixture:false}));await assertFails(deleteDoc(at(owner,"wsRevisions","h")));
});
test("personal scope supports same narrow save without permitting root writes",async()=>{
 await seed({path:personal});const ref=doc(owner,...personal,"wsBlocks","b");
 await assertSucceeds(getDoc(ref));await assertSucceeds(updateDoc(ref,save()));await assertFails(getDoc(doc(outsider,...personal,"wsBlocks","b")));await assertFails(updateDoc(doc(owner,...personal),{status:"archived"}));
});
test("activation identity and timestamp cannot be inserted or rewritten by legacy client",async()=>{
 await env.clearFirestore();await assertSucceeds(setDoc(at(owner),{title:"Legacy",status:"active"}));
 await assertFails(updateDoc(at(owner),{workspaceActivationId:"fake"}));
 await assertFails(updateDoc(at(owner),{workspaceActivatedAt:serverTimestamp()}));
 await seed({root:{workspaceActivationId:"activate-1",workspaceActivatedAt:ts}});
 await assertFails(updateDoc(at(owner),{workspaceActivationId:"other"}));
 await assertFails(updateDoc(at(owner),{workspaceActivatedAt:deleteField()}));
 await assertSucceeds(updateDoc(at(owner),{title:"Edited"}));
});
test("lifecycle fence prevents client recreation of purged project and job writes",async()=>{
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"users","alice","workspaceLifecycle","project-p"),{state:"completed"}));
 await assertFails(setDoc(at(owner),{title:"Recreated",status:"active"}));
 await assertFails(getDoc(doc(owner,"users","alice","workspaceLifecycle","project-p")));
 await assertFails(deleteDoc(doc(owner,"users","alice","workspaceLifecycle","project-p")));
 await assertFails(setDoc(at(owner),{title:"Recreated",status:"active",purgeOperationId:"fake"}));
});
test("external account fence blocks profile and all legacy collection writes, but not prior read policy",async()=>{
 await env.clearFirestore();const profile=doc(owner,"users","alice");
 await assertSucceeds(setDoc(profile,{displayName:"Alice"}));
 for(const kind of ["library","workBibliographies","savedAuthors","authorIdentityDecisions"])await assertSucceeds(setDoc(doc(owner,"users","alice",kind,"x"),{title:"Legacy"}));
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"workspaceAccountLifecycle","alice"),{state:"purging"}));
 await assertFails(updateDoc(profile,{displayName:"Changed"}));await assertSucceeds(getDoc(profile));
 for(const kind of ["library","workBibliographies","savedAuthors","authorIdentityDecisions"]){
  const ref=doc(owner,"users","alice",kind,"x");await assertFails(updateDoc(ref,{title:"Changed"}));await assertFails(deleteDoc(ref));await assertFails(setDoc(doc(owner,"users","alice",kind,"new"),{title:"New"}));
 }
 await assertFails(setDoc(at(owner),{title:"New",status:"active"}));
});
test("account fence blocks project, notebook and workspace mutations while leaving other owner isolated",async()=>{
 await seed();await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();await setDoc(doc(db,"workspaceAccountLifecycle","alice"),{state:"purging"});await setDoc(at(db,"notes","x"),{title:"Note"});});
 await assertFails(updateDoc(at(owner),{title:"Changed"}));await assertFails(setDoc(at(owner,"works","x"),{title:"New"}));await assertFails(updateDoc(at(owner,"notes","x"),{title:"Changed"}));await assertFails(deleteDoc(at(owner,"notes","x")));await assertFails(updateDoc(at(owner,"wsBlocks","b"),save()));
 await assertSucceeds(setDoc(doc(outsider,"users","bob","library","x"),{title:"Other"}));
});
test("account fence blocks personal writes and root recreation after deletion; record inaccessible",async()=>{
 await seed({path:personal});const fence=doc(owner,"workspaceAccountLifecycle","alice");
 await assertFails(setDoc(fence,{state:"purging"}));
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"workspaceAccountLifecycle","alice"),{state:"completed"}));
 await assertFails(updateDoc(doc(owner,...personal,"wsBlocks","b"),save()));
 await assertFails(setDoc(doc(owner,"users","alice"),{displayName:"Recreated"}));
 await assertFails(getDoc(fence));await assertFails(deleteDoc(fence));await assertFails(updateDoc(fence,{state:"open"}));
});
test("malformed account fence fails closed and cannot be bypassed by batch",async()=>{
 await seed();await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"workspaceAccountLifecycle","alice"),{}));
 const batch=writeBatch(owner);batch.update(at(owner,"wsBlocks","b"),save());batch.set(doc(owner,"users","alice","library","x"),{title:"New"});
 await assertFails(batch.commit());assert.equal((await getDoc(at(owner,"wsBlocks","b"))).data().revision,1);
});
test("scope fence blocks legacy and workspace writes even with an apparently active recreated root",async()=>{
 for(const state of ["purging","completed","malformed"]){
  await seed();
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   await setDoc(doc(db,"users","alice","workspaceLifecycle","project-p"),state==="malformed"?{}:{state});
   for(const kind of ["subprojects","authors","notes","noteBoards","noteLinks","works"])await setDoc(at(db,kind,"x"),{title:"Fixture"});
  });
  await assertFails(updateDoc(at(owner),{title:"Changed"}));
  await assertFails(updateDoc(at(owner),{deleting:true}));
  for(const kind of ["subprojects","authors","notes","noteBoards","noteLinks","works"]){
   await assertSucceeds(getDoc(at(owner,kind,"x"))); // unchanged legacy read policy
   await assertFails(setDoc(at(owner,kind,"new"),{title:"New"}));
   await assertFails(updateDoc(at(owner,kind,"x"),{title:"Changed"}));
   await assertFails(deleteDoc(at(owner,kind,"x")));
  }
  await assertFails(getDoc(at(owner,"wsBlocks","b")));
  await assertFails(updateDoc(at(owner,"wsBlocks","b"),save()));
  await assertFails(getDoc(at(owner,"wsPages","a")));
  // Another project is not fenced.
  await assertSucceeds(setDoc(doc(owner,"users","alice","projects","other"),{title:"Other",status:"active"}));
 }
});
test("personal tombstone denies workspace read and write while project stays usable",async()=>{
 await seed({path:personal});
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"users","alice","workspaceLifecycle","personal"),{state:"completed"}));
 const ref=doc(owner,...personal,"wsBlocks","b");
 await assertFails(getDoc(ref));await assertFails(updateDoc(ref,save()));
 await assertSucceeds(setDoc(at(owner),{title:"Independent",status:"active"}));
 await assertSucceeds(setDoc(at(owner,"notes","new"),{title:"Other scope"}));
});
test.after(async()=>{await trusted.close();await env.cleanup();});
