import test from "node:test";
import assert from "node:assert/strict";
import {randomUUID} from "node:crypto";
import {initializeApp as initializeAdmin,deleteApp as deleteAdmin} from "firebase-admin/app";
import {getAuth as getAdminAuth} from "firebase-admin/auth";
import {signInWithEmailAndPassword,signOut,onIdTokenChanged,getIdToken} from "firebase/auth";
import {doc,setDoc} from "firebase/firestore";
import {openNotebookEmulatorHarness} from "./workspace-notebook-read-emulator.mjs";
import {openNotebookAuthHarness} from "./workspace-notebook-auth-emulator.mjs";
import {createEmulatorNotebookReadSession} from "../../../js/workspace/application/notebook-projection.js";

const projectId="demo-workspace-validation";
const seed=await openNotebookEmulatorHarness(projectId);
let clockOffset=0;
const harness=await openNotebookAuthHarness(projectId,{now:()=>Date.now()+clockOffset});
const admin=initializeAdmin({projectId},"notebook-auth-fixture");
const adminAuth=getAdminAuth(admin);
const password="fixture-only-password-123";
const suffix=randomUUID();
const users=await Promise.all([true,true,false].map((emailVerified,i)=>adminAuth.createUser({email:"workspace-"+i+"-"+suffix+"@example.invalid",password,emailVerified})));
const [alice,bob,unverified]=users;
const scope={scopeKind:"personal"};
const ref={kind:"workLibrary",scopeKind:"library",id:"w"};
await seed.env.withSecurityRulesDisabled(async ctx=>{
 for(const [owner,title] of [[alice,"Obra de Alice"],[bob,"Obra de Bob"]]){
  await setDoc(doc(ctx.firestore(),"users",owner.uid,"library","w"),{title,authors:[{name:"Autor ficticio"}],year:1900});
 }
});
// Register an observer before changing credentials and wait for its initial snapshot.
async function change(action){
 let stop,first=true,ready,done;
 const initialized=new Promise(resolve=>{ready=resolve;});
 const changed=new Promise(resolve=>{done=resolve;});
 stop=onIdTokenChanged(harness.auth,()=>{if(first){first=false;ready();}else done();});
 try{await initialized;await action();await changed;}finally{stop();}
}
async function login(user){
 if(harness.auth.currentUser)await change(()=>signOut(harness.auth));
 await change(()=>signInWithEmailAndPassword(harness.auth,user.email,password));
}
const open=async user=>createEmulatorNotebookReadSession({uid:user.uid,scope,driver:await harness.connect()});
test("Auth emulator verified account reads own library and rejects another owner",{timeout:20000},async()=>{
 await login(alice);
 const driver=await harness.connect(),s=createEmulatorNotebookReadSession({uid:alice.uid,scope,driver});
 try{assert.equal((await s.read()).resolve(ref).title,"Obra de Alice");
  assert.throws(()=>createEmulatorNotebookReadSession({uid:bob.uid,scope,driver}),{code:"READ_ONLY"});
 }finally{s.destroy();driver.revoke();}
});
test("unverified and signed-out users cannot open a lease",{timeout:20000},async()=>{
 await login(unverified);await assert.rejects(harness.connect(),{code:"READ_ONLY"});
 await change(()=>signOut(harness.auth));await assert.rejects(harness.connect(),{code:"READ_ONLY"});
});
test("account transition invalidates an already issued projection",{timeout:20000},async()=>{
 await login(alice);const s=await open(alice);const p=await s.read();
 await login(bob);
 assert.equal(s.ended,true);assert.throws(()=>p.resolve(ref),{code:"SESSION_ENDED"});
 await assert.rejects(s.read(),{code:"SESSION_ENDED"});
 const next=await open(bob);try{assert.equal((await next.read()).resolve(ref).title,"Obra de Bob");}finally{next.destroy();s.destroy();}
});
test("same UID re-login invalidates old lease; fresh verified lease can be opened",{timeout:20000},async()=>{
 await login(alice);const s=await open(alice),p=await s.read();
 // Explicit sign-out/re-login also changes the auth session for the same UID.
 await login(alice);assert.equal(s.ended,true);assert.throws(()=>p.entries("workRef"),{code:"SESSION_ENDED"});
 const next=await open(alice);try{assert.equal((await next.read()).resolve(ref).title,"Obra de Alice");}finally{next.destroy();}
});
test("expired captured token cannot authorize further use even before an observer event",{timeout:20000},async()=>{
 await login(alice);const s=await open(alice),p=await s.read();
 try{clockOffset=7200000;assert.throws(()=>p.resolve(ref),{code:"SESSION_ENDED"});assert.equal(s.ended,true);}
 finally{clockOffset=0;s.destroy();}
});
test("verification downgrade detected after refreshed credentials",{timeout:20000},async()=>{
 await login(alice);const s=await open(alice),p=await s.read();
 try{
  await adminAuth.updateUser(alice.uid,{emailVerified:false});
  await change(()=>getIdToken(harness.auth.currentUser,true));
  assert.equal(s.ended,true);assert.throws(()=>p.resolve(ref),{code:"SESSION_ENDED"});
  await assert.rejects(harness.connect(),{code:"READ_ONLY"});
 }finally{await adminAuth.updateUser(alice.uid,{emailVerified:true});s.destroy();}
});
test("late SDK response cannot enter a different account session",{timeout:20000},async()=>{
 await login(alice);const driver=await harness.connect();
 let release,ready;const gate=new Promise(resolve=>{release=resolve;});
 const started=new Promise(resolve=>{ready=resolve;});
 let signal;
 const delayed={...driver,async readBundle(request,options){
  signal=options.signal;const bundle=await driver.readBundle(request,options);
  ready();await gate;return bundle;
 }};
 const s=createEmulatorNotebookReadSession({uid:alice.uid,scope,driver:delayed});
 const pending=s.read();const rejected=assert.rejects(pending,{code:"SESSION_ENDED"});
 try{await Promise.race([started,pending]);await login(bob);assert.equal(signal.aborted,true);assert.equal(s.ended,true);
 }finally{release();await rejected;s.destroy();driver.revoke();}
});
test.after(async()=>{
 try{await harness.close();}finally{try{await Promise.all(users.map(u=>adminAuth.deleteUser(u.uid)));}finally{await deleteAdmin(admin);await seed.close();}}
});
