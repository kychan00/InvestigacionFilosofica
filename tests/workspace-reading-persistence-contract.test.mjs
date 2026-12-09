import test from "node:test";
import assert from "node:assert/strict";
import {createReadingPersistenceSimulation,readPersistedReading,planReadingEnrollment,planReadingWrite} from "../js/workspace/application/reading-persistence-contract.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"},ref={kind:"workProject",...scope,id:"w"};
const state=(patch={})=>({role:null,status:null,currentPage:null,totalPages:null,...patch});
const time={seconds:1800000000,nanoseconds:0},epoch="assignment-epoch-0001";
const owner={uid,emailVerified:true};
const op=(record,patch={})=>({ref,expectedEpoch:record.assignmentEpoch,expectedRevision:record.revision,state:state({status:"reading",currentPage:30}),...patch});
const setup=()=>createReadingPersistenceSimulation({uid,scope,assignmentIds:["w"],now:()=>time});
test("legacy absence is distinct from null, future version and malformed timestamp",()=>{
 assert.deepEqual(readPersistedReading(undefined),{status:"unenrolled",record:null});
 const valid=planReadingEnrollment(undefined,epoch,time).record;
 assert.deepEqual(readPersistedReading(valid).record,valid);
 for(const raw of [null,{...valid,schemaVersion:2},{...valid,extra:true},{...valid,revision:0},{...valid,updatedAt:{seconds:1,nanoseconds:1e9}}])assert.throws(()=>readPersistedReading(raw),{code:"READ_ONLY"});
});
test("enrollment creates only blank state, and repeated enrollment preserves epoch and revision",()=>{
 const sim=setup(),s=sim.open(owner);
 assert.equal(s.read(ref).status,"unenrolled");
 const first=s.enroll(ref),second=s.enroll(ref);
 assert.equal(first.changed,true);assert.equal(first.record.revision,1);assert.deepEqual(first.record.state,state());
 assert.equal(second.changed,false);assert.deepEqual(first.record,second.record);
});
test("uninitialized assignment cannot accept an old or guessed update",()=>{
 const sim=setup(),s=sim.open(owner);
 assert.throws(()=>s.update(op({assignmentEpoch:epoch,revision:1})),{code:"CONFLICT"});
 assert.equal(s.read(ref).status,"unenrolled");
});
test("two leases cannot overwrite each other using the same revision",()=>{
 const sim=setup(),a=sim.open(owner),b=sim.open(owner),first=a.enroll(ref).record;
 const other=b.read(ref).record;
 const saved=a.update(op(first)).record;
 assert.equal(saved.revision,2);
 assert.throws(()=>b.update(op(other,{state:state({currentPage:50})})),{code:"CONFLICT"});
 assert.equal(b.read(ref).record.state.currentPage,30);
});
test("no-op preserves revision and timestamp, stale no-op is still conflict",()=>{
 const sim=setup(),a=sim.open(owner),initial=a.enroll(ref).record;
 assert.equal(a.update(op(initial,{state:state()})).changed,false);
 const saved=a.update(op(initial)).record;
 assert.deepEqual(a.update(op(saved)),{changed:false,record:saved});
 assert.throws(()=>a.update(op(initial)),{code:"CONFLICT"});
});
test("detach and reattach never revive an old epoch even when revision matches",()=>{
 const sim=setup(),a=sim.open(owner),old=a.enroll(ref).record;
 sim.detach("w");assert.throws(()=>a.read(ref),{code:"NOT_FOUND"});
 sim.attach("w");assert.equal(a.read(ref).status,"unenrolled");
 assert.throws(()=>a.update(op(old)),{code:"CONFLICT"});
 const fresh=a.enroll(ref).record;
 assert.notEqual(fresh.assignmentEpoch,old.assignmentEpoch);assert.equal(fresh.revision,old.revision);
 assert.throws(()=>a.update(op(old)),{code:"CONFLICT"});
 assert.deepEqual(a.read(ref).record.state,state());
});
test("wrong account, unverified session, foreign project and library ref fail",()=>{
 const sim=setup();assert.throws(()=>sim.open({uid:"bob",emailVerified:true}),{code:"READ_ONLY"});
 assert.throws(()=>sim.open({uid,emailVerified:false}),{code:"READ_ONLY"});
 const a=sim.open(owner),r=a.enroll(ref).record;
 assert.throws(()=>a.update(op(r,{ref:{...ref,projectId:"q"}})),{code:"INVALID"});
 assert.throws(()=>a.update(op(r,{ref:{kind:"workLibrary",scopeKind:"library",id:"w"}})),{code:"READ_ONLY"});
});
test("archived project is readable but writes fail; deleting and purging block access",()=>{
 const sim=setup(),a=sim.open(owner),r=a.enroll(ref).record;
 sim.setProjectState("archived");assert.deepEqual(a.read(ref).record,r);
 assert.throws(()=>a.update(op(r)),{code:"READ_ONLY"});
 for(const status of ["deleting","purging","missing"]){sim.setProjectState(status);assert.throws(()=>a.read(ref),{code:"NOT_FOUND"});assert.throws(()=>a.enroll(ref),{code:"NOT_FOUND"});}
});
test("lease retirement blocks late commands but does not erase other active lease",()=>{
 const sim=setup(),a=sim.open(owner),b=sim.open(owner),r=a.enroll(ref).record;
 a.close();assert.throws(()=>a.update(op(r)),{code:"SESSION_ENDED"});
 assert.equal(b.read(ref).record.revision,1);sim.revokeAll();
 assert.throws(()=>b.read(ref),{code:"SESSION_ENDED"});
 const c=sim.open(owner);assert.equal(c.read(ref).record.revision,1);sim.close();
 assert.throws(()=>c.read(ref),{code:"SESSION_ENDED"});
});
test("operations cannot supply a timestamp, future field or invalid progress",()=>{
 const sim=setup(),a=sim.open(owner),r=a.enroll(ref).record;
 for(const patch of [{updatedAt:time},{expectedRevision:0},{state:state({currentPage:10,totalPages:9})}])assert.throws(()=>a.update(op(r,patch)),{code:"INVALID"});
 assert.equal(a.read(ref).record.revision,1);
});
test("maximal revision cannot overflow, no-op still remains valid",()=>{
 const record={...planReadingEnrollment(undefined,epoch,time).record,revision:Number.MAX_SAFE_INTEGER};
 assert.equal(planReadingWrite(record,op(record,{state:state()}),scope,time).changed,false);
 assert.throws(()=>planReadingWrite(record,op(record),scope,time),{code:"LIMIT"});
});
test("reentrant fixture lifecycle change prevents enrollment on a recreated assignment",()=>{
 let sim,armed=true;
 sim=createReadingPersistenceSimulation({uid,scope,assignmentIds:["w"],now(){if(armed){armed=false;sim.detach("w");sim.attach("w");}return time;}});
 const a=sim.open(owner);assert.throws(()=>a.enroll(ref),{code:"CONFLICT"});assert.equal(a.read(ref).status,"unenrolled");
 assert.equal(a.enroll(ref).record.revision,1);
});

test("paused project remains readable but cannot enroll or update",()=>{
 const sim=setup(),s=sim.open(owner),r=s.enroll(ref).record;
 sim.attach("other");sim.setProjectState("paused");
 assert.deepEqual(s.read(ref).record,r);
 assert.throws(()=>s.enroll({...ref,id:"other"}),{code:"READ_ONLY"});
 assert.throws(()=>s.update(op(r)),{code:"READ_ONLY"});
 sim.setProjectState("active");assert.equal(s.read(ref).record.revision,1);
});
