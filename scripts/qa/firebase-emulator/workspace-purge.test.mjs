import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,getDocFromServer,updateDoc} from "firebase/firestore";
import {createWorkspacePurgeEmulator} from "./workspace-purge-emulator.mjs";
const projectId="demo-workspace-purge-fixture",token="verified-alice-fixture";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const purge=createWorkspacePurgeEmulator(projectId);
const u=["users","alice"],p=[...u,"projects","p"],scope={scopeKind:"project",projectId:"p"};
const sf=[...u,"workspaceLifecycle","project-p"],af=["workspaceAccountLifecycle","alice"],lib=[...u,"library","safe"],note=[...p,"notes","n"],receipt=[...p,"wsOperations","op"];
const scopeStep={scope,operationId:"scope-op",activationId:"activation"},scopeStart={...scopeStep,confirmation:"ELIMINAR DEFINITIVAMENTE",backupOffered:true};
const accountStep={operationId:"account-op"},accountStart={...accountStep,confirmation:"ELIMINAR MI CUENTA DEFINITIVAMENTE",backupOffered:true};
const root={workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation"};
const other=["users","bob","library","x"];
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const seed=async rows=>{await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{for(const [path,data] of rows)await setDoc(doc(ctx.firestore(),...path),data);});};
// withSecurityRulesDisabled resolves void, not the callback's result.
// Capture the fresh server observation before the privileged context closes.
const read=async path=>{
 let observed;
 await env.withSecurityRulesDisabled(async ctx=>{
  const s=await getDocFromServer(doc(ctx.firestore(),...path));
  observed=s.exists()?s.data():null;
 });
 assert.notEqual(observed,undefined,"Privileged fixture read must return a document or explicit null");
 return observed;
};
const err=(promise,code)=>assert.rejects(promise,e=>e.code===code);
test("scope start fences legacy writes; one batch removes descendants, separate step completes root",async()=>{
 await seed([[u,{displayName:"Fixture"}],[p,root],[note,{}],[receipt,{}],[lib,{}],[other,{}]]);
 // Verify the helper itself against a known live and missing document.
 assert.deepEqual(await read(p),root);assert.equal(await read(sf),null);
 assert.equal((await purge.startScope(scopeStart,token)).writeCount,2);
 await assertFails(updateDoc(doc(owner,...note),{title:"Changed"}));
 await assertFails(setDoc(doc(owner,...p,"notes","new"),{}));
 const first=await purge.stepScope(scopeStep,token);
 assert.equal(first.state,"purging");assert.equal(first.deletedCount,2);assert.equal(first.writeCount,3);
 assert.ok(await read(p));assert.equal(await read(note),null);assert.equal(await read(receipt),null);
 const done=await purge.stepScope(scopeStep,token);
 assert.equal(done.state,"completed");assert.equal(done.writeCount,2);assert.equal(await read(p),null);
 assert.equal((await read(sf)).state,"completed");assert.ok(await read(lib));assert.ok(await read(other));
 assert.equal((await purge.stepScope(scopeStep,token)).writeCount,0);
});
test("lost committed scope batch resumes fresh without deleting twice",async()=>{
 await seed([[u,{}],[p,root],[note,{}]]);
 await purge.startScope(scopeStart,token);
 const lost=createWorkspacePurgeEmulator(projectId,{afterCommit:()=>{throw Error("fixture ACK lost");}});
 try{await err(lost.stepScope(scopeStep,token),"ACK_UNKNOWN");}finally{await lost.close();}
 assert.equal(await read(note),null);assert.equal((await read(sf)).deletedCount,1);
 const done=await purge.stepScope(scopeStep,token);assert.equal(done.deletedCount,1);assert.equal(done.state,"completed");
});
test("account purge scans orphan below missing project, removes leaves then profile, never claims external cleanup",async()=>{
 await seed([[u,{}],[note,{}],[lib,{}],[other,{}]]);
 assert.equal((await purge.startAccount(accountStart,token)).writeCount,1);
 await assertFails(setDoc(doc(owner,...u,"library","late"),{}));
 const batch=await purge.stepAccount(accountStep,token);assert.equal(batch.state,"purging");assert.equal(batch.writeCount,2);
 assert.ok(await read(u));assert.equal(await read(note),null);
 const done=await purge.stepAccount(accountStep,token);assert.equal(done.state,"dataRemoved");assert.equal(done.nextAction,"verifyExternal");
 assert.equal(await read(u),null);assert.ok(await read(other));assert.equal((await read(af)).state,"dataRemoved");
 assert.equal((await purge.stepAccount(accountStep,token)).writeCount,0);
});
test("unknown descendant cancels entire scope batch; completed replay checks new orphans",async()=>{
 const hidden=[...note,"unknown","x"];
 await seed([[u,{}],[p,root],[note,{}],[hidden,{}],[receipt,{}]]);
 await purge.startScope(scopeStart,token);await err(purge.stepScope(scopeStep,token),"INVALID");
 assert.ok(await read(note));assert.ok(await read(receipt));assert.equal((await read(sf)).deletedCount,0);
 await seed([[sf,{schemaVersion:1,state:"completed",operationId:"scope-op",activationId:"activation",createdAt:{},updatedAt:{},deletedCount:0}],[note,{}]]);
 await err(purge.stepScope(scopeStep,token),"CONFLICT");assert.ok(await read(note));
});
test("two adapters serialize destructive steps within the same process",async()=>{
 await seed([[u,{}],[p,root],[note,{}]]);
 await purge.startScope(scopeStart,token);
 const otherWorker=createWorkspacePurgeEmulator(projectId);
 try{
  const a=purge.stepScope(scopeStep,token),b=otherWorker.stepScope(scopeStep,token);
  const settled=await Promise.allSettled([a,b]);assert.equal(settled[0].status,"fulfilled");assert.equal(settled[1].status,"rejected");assert.equal(settled[1].reason.code,"CONFLICT");
  assert.equal((await read(sf)).deletedCount,1);
 }finally{await otherWorker.close();}
});
test("global fence stops independent scope worker; exact confirmation and credentials required",async()=>{
 await seed([[u,{}],[p,root],[note,{}]]);
 await err(purge.startScope({...scopeStart,backupOffered:false},token),"INVALID");
 await err(purge.startScope({...scopeStart,uid:"bob"},token),"INVALID");
 await err(purge.startScope(scopeStart,"wrong"),"UNAUTHENTICATED");
 assert.equal(await read(sf),null);
 await purge.startScope(scopeStart,token);await purge.startAccount(accountStart,token);
 await err(purge.stepScope(scopeStep,token),"NOT_FOUND");assert.ok(await read(note));
 assert.throws(()=>createWorkspacePurgeEmulator("production-project"));
 assert.throws(()=>createWorkspacePurgeEmulator("demo-workspace-validation"));
});
test("account purge leaves unknown nested paths and safe records untouched",async()=>{
 const hidden=[...note,"unknown","x"];
 await seed([[u,{}],[hidden,{}],[lib,{}]]);
 await purge.startAccount(accountStart,token);await err(purge.stepAccount(accountStep,token),"INVALID");
 assert.ok(await read(lib));assert.ok(await read(hidden));assert.ok(await read(u));
});
test.after(async()=>{await purge.close();await env.cleanup();});
