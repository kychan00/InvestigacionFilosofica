import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,updateDoc,deleteDoc,getDocFromServer,Timestamp} from "firebase/firestore";
import {createReadingTrustedEmulator} from "./workspace-reading-trusted-emulator.mjs";
const projectId="demo-workspace-reading-trusted";
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const trusted=createReadingTrustedEmulator(projectId);
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const token="verified-alice-fixture",scope={scopeKind:"project",projectId:"p"};
const ref={kind:"workProject",...scope,id:"w"},request={scope,ref,expectedActivationId:"activation-a"};
const root=["users","alice","projects","p"],assignment=[...root,"works","w"];
const t=Timestamp.fromMillis(1000);
const legacy={id:"w",title:"Obra ficticia",addedAt:t,updatedAt:t,cardStyle:"default"};
const rootData={workspaceVersion:1,treeRevision:1,workspaceActivationId:"activation-a",status:"active",updatedAt:t};
const notePath=[...root,"notes","n"],bibPath=["users","alice","workBibliographies","w"];
const note={body:"Evidencia histórica",source:{title:"Obra ficticia"}},bib={edition:{year:2020}};
const get=async path=>(await getDocFromServer(doc(owner,...path))).data();
async function privileged(fn){return env.withSecurityRulesDisabled(ctx=>fn(ctx.firestore()));}
async function seed(){
 await env.clearFirestore();
 await privileged(async db=>{
  for(const [path,data] of [[["users","alice"],{displayName:"Alice"}],[root,rootData],[assignment,legacy],[notePath,note],[bibPath,bib]])await setDoc(doc(db,...path),data);
 });
}
const read=()=>trusted.inspect(request,token);
const detachRequest=r=>({...request,expectedEpoch:r.assignmentEpoch,expectedRevision:r.revision});
test("reading SDK adapter rejects non-demo target, wrong credential and closed port",async()=>{
 assert.throws(()=>createReadingTrustedEmulator("production-project"));
 await seed();await assert.rejects(trusted.enroll(request,"wrong"),{code:"UNAUTHENTICATED"});
 const p=createReadingTrustedEmulator(projectId);await p.close();
 await assert.rejects(p.inspect(request,token),{code:"SESSION_ENDED"});
 assert.equal((await get(assignment)).wsReading,undefined);
});
test("real enrollment writes only blank map with nested server Timestamp",async()=>{
 await seed();const before=await get(assignment),projectBefore=await get(root);
 assert.deepEqual(await trusted.enroll(request,token),{status:"enrolled",requiresFreshRead:true});
 const {wsReading,...rest}=await get(assignment);
 assert.deepEqual(rest,before);assert.deepEqual(await get(root),projectBefore);
 assert.ok(wsReading.updatedAt instanceof Timestamp);
 assert.ok(wsReading.updatedAt.toMillis()>1000);
 assert.match(wsReading.assignmentEpoch,/^[a-f0-9]{48}$/);
 assert.equal(wsReading.revision,1);assert.deepEqual(wsReading.state,{role:null,status:null,currentPage:null,totalPages:null});
 const current=await read();assert.equal(current.record.assignmentEpoch,wsReading.assignmentEpoch);
 assert.deepEqual(current.record.updatedAt,{seconds:wsReading.updatedAt.seconds,nanoseconds:wsReading.updatedAt.nanoseconds});
 assert.equal(current.historicalOutcome,"notEstablished");
 await assertFails(updateDoc(doc(owner,...assignment),{"wsReading.state.currentPage":10}));
});
test("concurrent independent SDK enrollment converges to one identity, no reset on repeat",async()=>{
 await seed();const second=createReadingTrustedEmulator(projectId);
 try{
  const results=await Promise.all([trusted.enroll(request,token),second.enroll(request,token)]);
  assert.deepEqual(results.map(x=>x.status).sort(),["alreadyEnrolled","enrolled"]);
  const before=await get(assignment);
  assert.equal((await second.enroll(request,token)).status,"alreadyEnrolled");
  assert.deepEqual(await get(assignment),before);
 }finally{await second.close();}
});
test("reading SDK denies account/project fences, inactive root and stale activation",async()=>{
 for(const [path,patch] of [
  [["workspaceAccountLifecycle","alice"],{state:"completed"}],
  [["users","alice","workspaceLifecycle","project-p"],{state:"purging"}],
  [root,{status:"paused"}],[root,{status:"archived"}],[root,{deleting:true}],[root,{purging:true}],
  [root,{workspaceActivationId:"activation-b"}]
 ]){
  await seed();await privileged(db=>setDoc(doc(db,...path),patch,{merge:true}));
  await assert.rejects(trusted.enroll(request,token));
  assert.equal((await get(assignment)).wsReading,undefined);
 }
});
test("malformed and future maps cannot be reset, including timestamp-shaped maps",async()=>{
 for(const mode of ["null","future","fakeTimestamp"]){
  await seed();
  const value=mode==="null"?null:{schemaVersion:mode==="future"?99:1,assignmentEpoch:"fixture-epoch-000001",revision:1,state:{role:null,status:null,currentPage:null,totalPages:null},updatedAt:mode==="fakeTimestamp"?{seconds:1,nanoseconds:0}:t};
  await privileged(db=>updateDoc(doc(db,...assignment),{wsReading:value}));
  const before=await get(assignment);
  await assert.rejects(trusted.enroll(request,token),{code:"READ_ONLY"});
  assert.deepEqual(await get(assignment),before);
 }
});
test("guarded detach checks revision and removes only current assignment",async()=>{
 await seed();await trusted.enroll(request,token);const r=(await read()).record;
 await assert.rejects(trusted.detach({...detachRequest(r),expectedRevision:2},token),{code:"CONFLICT"});
 assert.equal((await read()).record.assignmentEpoch,r.assignmentEpoch);
 const rootBefore=await get(root);
 assert.equal((await trusted.detach(detachRequest(r),token)).status,"detached");
 assert.equal(await get(assignment),undefined);
 assert.deepEqual(await get(notePath),note);assert.deepEqual(await get(bibPath),bib);
 const {updatedAt,...rest}=await get(root),{updatedAt:priorTime,...priorRest}=rootBefore;
 assert.deepEqual(rest,priorRest);assert.ok(updatedAt instanceof Timestamp);assert.ok(updatedAt.toMillis()>priorTime.toMillis());
 assert.deepEqual(await read(),{status:"missing",record:null,writable:false,canEnroll:false,historicalOutcome:"notEstablished"});
});
test("real detach/recreate rejects old identity even when revision is again one",async()=>{
 await seed();await trusted.enroll(request,token);const old=(await read()).record;
 await trusted.detach(detachRequest(old),token);
 // Legacy creation remains allowed in this candidate.
 await setDoc(doc(owner,...assignment),legacy);
 await trusted.enroll(request,token);const next=(await read()).record;
 assert.notEqual(next.assignmentEpoch,old.assignmentEpoch);assert.equal(next.revision,old.revision);
 await assert.rejects(trusted.detach(detachRequest(old),token),{code:"CONFLICT"});
 assert.equal((await read()).record.assignmentEpoch,next.assignmentEpoch);
});
test("post-commit lost enrollment ACK requires inspection; no replay or invented receipt",async()=>{
 await seed();let calls=0;
 const fault=createReadingTrustedEmulator(projectId,{afterCommit(){calls++;throw Error("fixture lost ACK");}});
 try{
  await assert.rejects(fault.enroll(request,token),{code:"ACK_UNKNOWN"});
  assert.equal(calls,1);
  const current=await fault.inspect(request,token);
  assert.equal(current.status,"ready");assert.equal(current.historicalOutcome,"notEstablished");
  assert.equal(current.record.revision,1);
  const stored=await get(assignment);
  assert.deepEqual(await get(assignment),stored);assert.equal(calls,1);
 }finally{await fault.close();}
});
test("post-commit lost detach ACK: absence is not a historical receipt; recreation preserved",async()=>{
 await seed();await trusted.enroll(request,token);const old=(await read()).record;
 const fault=createReadingTrustedEmulator(projectId,{afterCommit(){throw Error("fixture lost ACK");}});
 try{
  await assert.rejects(fault.detach(detachRequest(old),token),{code:"ACK_UNKNOWN"});
  assert.equal((await fault.inspect(request,token)).status,"missing");
  await setDoc(doc(owner,...assignment),legacy);await trusted.enroll(request,token);
  const current=await fault.inspect(request,token);
  assert.equal(current.historicalOutcome,"notEstablished");assert.notEqual(current.record.assignmentEpoch,old.assignmentEpoch);
  await assert.rejects(trusted.detach(detachRequest(old),token),{code:"CONFLICT"});
 }finally{await fault.close();}
});
test("legacy direct detach of enrolled record remains an explicit migration blocker",async()=>{
 await seed();await trusted.enroll(request,token);
 await deleteDoc(doc(owner,...assignment));
 assert.equal((await read()).status,"missing");
 // This positive legacy assertion documents the unresolved bypass of guarded
 // detach; it must be replaced with a denial when migration is approved.
});
test("inspection exposes enrollment separately and observes current lifecycle",async()=>{
 await seed();
 assert.deepEqual(await read(),{status:"unenrolled",record:null,writable:false,canEnroll:true,historicalOutcome:"notEstablished"});
 await trusted.enroll(request,token);
 assert.equal((await read()).writable,true);assert.equal((await read()).canEnroll,false);
 await privileged(db=>updateDoc(doc(db,...root),{status:"paused"}));
 assert.equal((await read()).writable,false);
 await privileged(db=>updateDoc(doc(db,...root),{status:"active"}));
 assert.equal((await read()).writable,true);
 await privileged(db=>setDoc(doc(db,"users","alice","workspaceLifecycle","project-p"),{state:"purging"}));
 await assert.rejects(read(),{code:"NOT_FOUND"});
});
test("stale guarded detach leaves project timestamp and academic records unchanged",async()=>{
 await seed();await trusted.enroll(request,token);const r=(await read()).record;
 const before=await get(root),workBefore=await get(assignment);
 await assert.rejects(trusted.detach({...detachRequest(r),expectedRevision:2},token),{code:"CONFLICT"});
 assert.deepEqual(await get(root),before);assert.deepEqual(await get(assignment),workBefore);
 assert.deepEqual(await get(notePath),note);assert.deepEqual(await get(bibPath),bib);
});
const updateRequest=(record,currentPage=30)=>({...detachRequest(record),state:{role:"primary",status:"reading",currentPage,totalPages:100}});
test("trusted update changes only enrolled map, preserves academic data and sets server timestamp",async()=>{
 await seed();await trusted.enroll(request,token);const prior=(await read()).record;
 const {wsReading:previous,...workBefore}=await get(assignment),projectBefore=await get(root);
 const cmd=updateRequest(prior);
 assert.deepEqual(await trusted.update(cmd,token),{status:"updated",requiresFreshRead:true});
 const {wsReading,...rest}=await get(assignment);
 assert.deepEqual(rest,workBefore);assert.deepEqual(await get(root),projectBefore);
 assert.deepEqual(await get(notePath),note);assert.deepEqual(await get(bibPath),bib);
 assert.equal(wsReading.assignmentEpoch,prior.assignmentEpoch);assert.equal(wsReading.revision,prior.revision+1);
 assert.deepEqual(wsReading.state,cmd.state);assert.ok(wsReading.updatedAt instanceof Timestamp);
 assert.ok(wsReading.updatedAt.toMillis()>=previous.updatedAt.toMillis());
 assert.deepEqual((await read()).record.state,cmd.state);
 await assertFails(updateDoc(doc(owner,...assignment),{"wsReading.state.currentPage":40}));
});
test("no-op neither writes nor invokes commit hook; stale equal state still conflicts",async()=>{
 await seed();await trusted.enroll(request,token);const prior=(await read()).record;
 let calls=0;const p=createReadingTrustedEmulator(projectId,{afterCommit(){calls++;}});
 try{
  const before=await get(assignment),cmd={...detachRequest(prior),state:prior.state};
  assert.deepEqual(await p.update(cmd,token),{status:"unchanged",requiresFreshRead:true});
  assert.deepEqual(await get(assignment),before);assert.equal(calls,0);
  await assert.rejects(p.update({...cmd,expectedRevision:prior.revision+1},token),{code:"CONFLICT"});
  assert.equal(calls,0);assert.deepEqual(await get(assignment),before);
 }finally{await p.close();}
});
test("two independent transactional updates from one revision cannot both overwrite",async()=>{
 await seed();await trusted.enroll(request,token);const prior=(await read()).record;
 const p=createReadingTrustedEmulator(projectId);
 try{
  const outcomes=await Promise.allSettled([trusted.update(updateRequest(prior,30),token),p.update(updateRequest(prior,60),token)]);
  const winners=outcomes.map((o,i)=>({o,i})).filter(({o})=>o.status==="fulfilled");
  assert.equal(winners.length,1);assert.equal(winners[0].o.value.status,"updated");
  const loser=outcomes[1-winners[0].i];assert.equal(loser.status,"rejected");
  // A retry after staging can conservatively report unknown instead of conflict.
  assert.ok(["CONFLICT","ACK_UNKNOWN"].includes(loser.reason.code));
  const current=(await read()).record;
  assert.equal(current.revision,prior.revision+1);assert.equal(current.state.currentPage,winners[0].i===0?30:60);
 }finally{await p.close();}
});
test("update rejects stale incarnation after detach and recreation",async()=>{
 await seed();await trusted.enroll(request,token);const old=(await read()).record,cmd=updateRequest(old);
 await trusted.detach(detachRequest(old),token);await setDoc(doc(owner,...assignment),legacy);
 await trusted.enroll(request,token);const before=await get(assignment);
 await assert.rejects(trusted.update(cmd,token),{code:"CONFLICT"});
 assert.deepEqual(await get(assignment),before);
});
test("update rejects missing enrollment, foreign credentials, incompatible maps and inactive project",async()=>{
 await seed();const cmd={...request,expectedEpoch:"fixture-epoch-000001",expectedRevision:1,state:{role:null,status:null,currentPage:null,totalPages:null}};
 await assert.rejects(trusted.update(cmd,"wrong"),{code:"UNAUTHENTICATED"});
 await assert.rejects(trusted.update(cmd,token),{code:"CONFLICT"});
 await privileged(db=>updateDoc(doc(db,...assignment),{wsReading:null}));
 await assert.rejects(trusted.update(cmd,token),{code:"READ_ONLY"});
 assert.equal((await get(assignment)).wsReading,null);
 await seed();await trusted.enroll(request,token);const prior=(await read()).record;
 const before=await get(assignment);
 for(const status of ["paused","archived"]){
  await privileged(db=>updateDoc(doc(db,...root),{status}));
  await assert.rejects(trusted.update(updateRequest(prior),token),{code:"READ_ONLY"});
  assert.deepEqual(await get(assignment),before);
 }
 await privileged(db=>updateDoc(doc(db,...root),{status:"active"}));
 await privileged(db=>setDoc(doc(db,"users","alice","workspaceLifecycle","project-p"),{state:"purging"}));
 await assert.rejects(trusted.update(updateRequest(prior),token),{code:"NOT_FOUND"});
 assert.deepEqual(await get(assignment),before);
});
test("lost update ACK requires fresh inspection, never automatic replay",async()=>{
 await seed();await trusted.enroll(request,token);const prior=(await read()).record;let calls=0;
 const p=createReadingTrustedEmulator(projectId,{afterCommit(){calls++;throw Error("fixture lost ACK");}});
 try{
  const cmd=updateRequest(prior);
  await assert.rejects(p.update(cmd,token),{code:"ACK_UNKNOWN"});assert.equal(calls,1);
  const current=await p.inspect(request,token);
  assert.equal(current.record.revision,prior.revision+1);assert.deepEqual(current.record.state,cmd.state);
  assert.equal(current.historicalOutcome,"notEstablished");
  await assert.rejects(p.update(cmd,token),{code:"CONFLICT"});
  assert.equal(calls,1);assert.equal((await read()).record.revision,prior.revision+1);
 }finally{await p.close();}
});
test("every privileged reading mutation and inspection stops at scope or account tombstone",async()=>{
 for(const fencePath of [["workspaceAccountLifecycle","alice"],["users","alice","workspaceLifecycle","project-p"]]){
  await seed();await trusted.enroll(request,token);
  const r=(await read()).record,op=detachRequest(r);
  const before=await get(assignment),rootBefore=await get(root);
  await privileged(db=>setDoc(doc(db,...fencePath),{}));
  for(const call of [()=>trusted.inspect(request,token),()=>trusted.enroll(request,token),()=>trusted.update({...op,state:{role:"primary",status:"reading",currentPage:1,totalPages:20}},token),()=>trusted.detach(op,token)])await assert.rejects(call,e=>e.code==="NOT_FOUND");
  assert.deepEqual(await get(assignment),before);assert.deepEqual(await get(root),rootBefore);
  assert.deepEqual(await get(notePath),note);assert.deepEqual(await get(bibPath),bib);
 }
});
test.after(async()=>{try{await trusted.close();}finally{await env.cleanup();}});
