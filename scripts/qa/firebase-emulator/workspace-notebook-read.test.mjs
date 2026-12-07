import test from "node:test";
import assert from "node:assert/strict";
import {assertFails} from "@firebase/rules-unit-testing";
import {doc,collection,getDocFromServer,getDocsFromServer,setDoc,deleteDoc,Timestamp} from "firebase/firestore";
import {openNotebookEmulatorHarness} from "./workspace-notebook-read-emulator.mjs";
import {createEmulatorNotebookReadSession} from "../../../js/workspace/application/notebook-projection.js";
import {newResearchNote} from "../../../js/research-notes-model.js";
const harness=await openNotebookEmulatorHarness("demo-workspace-notebook-read");
const {env}=harness,uid="alice",scope={scopeKind:"project",projectId:"p"};
const path=["users",uid,"projects","p"],work={id:"w",title:"Obra ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book"};
const literal="  λόγος — fragmento ficticio.\n  ",note=newResearchNote(work,{type:"quote",body:literal,locator:{type:"page",value:"12"},edition:{label:"Edición ficticia",year:2020}});
const ref={kind:"note",...scope,id:"n"};
async function seed(){
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  for(const [p,data] of [
   [path,{title:"Proyecto",status:"active"}],
   [["users",uid,"library","w"],{...work,id:"forged-library-id"}],
   [[...path,"works","w"],{...work,id:"forged-work-id"}],
   [[...path,"notes","n"],{...note,id:"forged-note-id"}],
   [["users",uid,"projects","q"],{title:"Otro proyecto",status:"active"}],
   [["users",uid,"projects","q","notes","n"],{...note,body:"Otra nota"}],
   [["users","bob","library","w"],{...work,title:"Obra de Bob"}],
   [["users","bob","projects","p"],{title:"Proyecto de Bob",status:"active"}],
   [["users","bob","projects","p","notes","n"],{...note,body:"Nota de Bob"}]
  ])await setDoc(doc(db,...p),data);
 });
}
const session=(driver,selected=scope,owner=uid)=>createEmulatorNotebookReadSession({uid:owner,scope:selected,driver});
const connect=()=>harness.connect({uid,emailVerified:true});
const adminChange=fn=>env.withSecurityRulesDisabled(ctx=>fn(ctx.firestore()));
test("verified fixture client reads canonical IDs, literal and separate work identities",async()=>{
 await seed();const driver=connect(),s=session(driver);
 try{const p=await s.read();assert.equal(p.resolve(ref).body,literal);assert.equal(p.citationEvidence(ref).sourceAvailable,true);
  assert.equal(p.resolve({...ref,id:"forged-note-id"}),null);
  assert.equal(p.resolve({kind:"workLibrary",scopeKind:"library",id:"w"}).title,work.title);
  assert.equal(p.resolve({kind:"workProject",...scope,id:"w"}).id,"w");
  assert.equal(p.resolve({...ref,projectId:"q"}),null);
  assert.equal(p.entries("workRef").length,2);assert.equal(p.entries("noteRef").length,1);
 }finally{s.destroy();driver.revoke();}
});
test("personal scope reads library only; different project same note ID remains separate",async()=>{
 await seed();const driver=connect(),a=session(driver,{scopeKind:"personal"}),b=session(driver,{scopeKind:"project",projectId:"q"});
 try{const p=await a.read();assert.equal(p.entries("workRef").length,1);assert.equal(p.entries("noteRef").length,0);
  const q=await b.read();assert.equal(q.resolve({...ref,projectId:"q"}).body,"Otra nota");assert.equal(q.resolve(ref),null);
 }finally{a.destroy();b.destroy();driver.revoke();}
});
test("Firestore rules deny foreign, unverified and anonymous SDK reads",async()=>{
 await seed();for(const ctx of [env.authenticatedContext("bob",{email_verified:true}),env.authenticatedContext(uid,{email_verified:false}),env.unauthenticatedContext()]){
  const db=ctx.firestore();await assertFails(getDocFromServer(doc(db,...path)));
  await assertFails(getDocsFromServer(collection(db,...path,"notes")));
  await assertFails(getDocsFromServer(collection(db,"users",uid,"library")));
 }
 const driver=harness.connect({uid:"bob",emailVerified:true}),s=session(driver,scope,"bob");
 try{assert.throws(()=>session(driver));const p=await s.read();assert.equal(p.resolve(ref).body,"Nota de Bob");}
 finally{s.destroy();driver.revoke();}
});
test("deleting, purging or missing project denies bundle even when legacy children are readable",async()=>{
 await seed();const driver=connect(),s=session(driver);
 try{
  for(const data of [{deleting:true},{purging:true},{status:"purging"}]){
   await adminChange(db=>setDoc(doc(db,...path),data));await assert.rejects(s.read(),{code:"NOT_FOUND"});assert.equal(s.current,null);
  }
  await adminChange(db=>deleteDoc(doc(db,...path)));await assert.rejects(s.read(),{code:"NOT_FOUND"});
 }finally{s.destroy();driver.revoke();}
});
test("fresh read after legacy note edit and work detach preserves historical evidence",async()=>{
 await seed();const driver=connect(),s=session(driver);
 try{
  const first=await s.read();
  await adminChange(async db=>{await setDoc(doc(db,...path,"notes","n"),{body:"  Actualizada.  "},{merge:true});await deleteDoc(doc(db,...path,"works","w"));});
  s.invalidate();assert.throws(()=>first.resolve(ref),{code:"SESSION_ENDED"});
  const p=await s.read();assert.equal(p.citationEvidence(ref).literal,"  Actualizada.  ");assert.equal(p.citationEvidence(ref).sourceAvailable,false);assert.equal(p.citationEvidence(ref).source.metadata.title,work.title);
 }finally{s.destroy();driver.revoke();}
});
test("fixture revocation clears current and denies late SDK result",async()=>{
 await seed();const driver=connect(),s=session(driver);
 try{const p=await s.read();const pending=s.read();driver.revoke();await assert.rejects(pending,{code:"SESSION_ENDED"});assert.equal(s.ended,true);assert.throws(()=>p.entries("noteRef"),{code:"SESSION_ENDED"});}
 finally{s.destroy();driver.revoke();}
});
test("driver rejects forged collection paths and epoch before SDK requests",async()=>{
 await seed();const driver=connect();
 try{const request={uid,epoch:driver.readContext().epoch,scope,limit:2001,paths:{library:["users","bob","library"],project:path,works:[...path,"works"],notes:[...path,"notes"]}};
 await assert.rejects(driver.readBundle(request),{code:"CONFLICT"});
 request.paths.library=["users",uid,"library"];request.epoch="wrong";await assert.rejects(driver.readBundle(request),{code:"CONFLICT"});
 }finally{driver.revoke();}
});
test("opt-in SDK reading projection uses canonical assignment ID, strict timestamp and existing lease",async()=>{
 await seed();const driver=connect();
 const s=createEmulatorNotebookReadSession({uid,scope,driver,includeReadings:true});
 try{
  const stored={schemaVersion:1,assignmentEpoch:"fixture-epoch-000001",revision:2,state:{role:"primary",status:"reading",currentPage:10,totalPages:100},updatedAt:Timestamp.fromMillis(1000)};
  await adminChange(async db=>{
   await setDoc(doc(db,...path),{workspaceVersion:1,workspaceActivationId:"activation-a"},{merge:true});
   await setDoc(doc(db,...path,"works","w"),{wsReading:stored},{merge:true});
   await setDoc(doc(db,...path,"works","bad"),{...work,wsReading:{...stored,updatedAt:{seconds:1,nanoseconds:0}}});
   await setDoc(doc(db,...path,"works","legacy"),work);
   await setDoc(doc(db,"users",uid,"library","w"),{wsReading:stored},{merge:true});
  });
  const p=await s.read(),r={kind:"workProject",...scope,id:"w"};
  assert.equal(p.readingList().length,3);assert.equal(p.readingGet(r).progress.percent,10);
  assert.equal(p.readingGet(r).record.updatedAt.seconds,1);assert.equal(p.readingGet(r).writable,false);
  assert.equal(p.readingGet({...r,id:"bad"}).status,"incompatible");
  assert.equal(p.readingGet({...r,id:"legacy"}).status,"unenrolled");
  assert.throws(()=>p.readingGet({...r,id:"forged-work-id"}),{code:"NOT_FOUND"});
  await adminChange(db=>deleteDoc(doc(db,...path,"works","w")));
  const next=await s.read();assert.equal(next.readingList().length,2);
  assert.throws(()=>p.readingGet(r),{code:"SESSION_ENDED"});
  assert.equal(next.citationEvidence(ref).sourceAvailable,false);
  driver.revoke();assert.throws(()=>next.readingList(),{code:"SESSION_ENDED"});
 }finally{s.destroy();driver.revoke();}
});
test("opt-in SDK bibliography reads assigned exact IDs and preserves private provenance",async()=>{
 await seed();const driver=connect(),s=createEmulatorNotebookReadSession({uid,scope,driver,includeReadings:true,includeReadingBibliography:true});
 try{
  await adminChange(async db=>{
   await setDoc(doc(db,...path),{workspaceVersion:1,workspaceActivationId:"activation-a"},{merge:true});
   await setDoc(doc(db,...path,"works","w"),{publisher:"Editorial registrada",doi:"10.1234/registered"},{merge:true});
   await setDoc(doc(db,...path,"works","other"),work);
   await setDoc(doc(db,"users",uid,"workBibliographies","w"),{id:"forged",edition:{year:2020,publisher:"Editorial privada"},bibliography:{kind:"book",authors:"QA, A.",title:"Edición privada"}});
   await setDoc(doc(db,"users",uid,"workBibliographies","unassigned"),{edition:{year:1999},bibliography:{title:"No asignada"}});
  });
  const p=await s.read(),r={kind:"workProject",...scope,id:"w"};
  assert.equal(p.readingBibliographyList().length,2);
  assert.equal(p.readingBibliographyGet(r).registered.source.doi,"10.1234/registered");
  assert.equal(p.readingBibliographyGet(r).privateRecord.fields.edition.year,2020);
  assert.equal(p.readingBibliographyGet({...r,id:"other"}).privateStatus,"absent");
  assert.throws(()=>p.readingBibliographyGet({...r,id:"unassigned"}),{code:"NOT_FOUND"});
  await adminChange(db=>deleteDoc(doc(db,...path,"works","w")));
  const next=await s.read();assert.equal(next.readingBibliographyList().length,1);
  assert.throws(()=>p.readingBibliographyGet(r),{code:"SESSION_ENDED"});
  assert.equal(next.citationEvidence(ref).literal,literal);
 }finally{s.destroy();driver.revoke();}
});
test.after(()=>harness.close());
