import test from "node:test";
import assert from "node:assert/strict";
import {planTrustedReadingUpdate as update,readingCommandPaths} from "../js/workspace/application/reading-enrollment-plan.js";
import {planReadingEnrollment} from "../js/workspace/application/reading-persistence-contract.js";
const actor={uid:"alice",emailVerified:true,allowed:true,revocationChecked:true};
const scope={scopeKind:"project",projectId:"p"},ref={kind:"workProject",...scope,id:"w"};
const epoch="fixture-epoch-000001",time={seconds:1800000000,nanoseconds:0};
const record=planReadingEnrollment(undefined,epoch,time).record;
const state={role:"primary",status:"reading",currentPage:30,totalPages:100};
const request={scope,ref,expectedActivationId:"activation-a",expectedEpoch:epoch,expectedRevision:1,state};
const obs=(patch={})=>({account:{},accountFence:null,project:{workspaceVersion:1,treeRevision:1,status:"active",workspaceActivationId:"activation-a"},projectFence:null,assignment:{title:"Private work",wsReading:record},...patch});
const run=(patch={})=>update({actor,request,observation:obs(),...patch});
test("trusted update changes only wsReading and uses a nested server timestamp",()=>{
 const result=run();
 assert.equal(result.authorized,false);assert.equal(result.requiresSingleTransaction,true);assert.equal(result.requiresFreshRead,true);
 assert.equal(result.protocol,"reading-update-v1");
 assert.deepEqual(result.writes,[{method:"update",path:["users","alice","projects","p","works","w"],fields:{wsReading:{schemaVersion:1,assignmentEpoch:epoch,revision:2,state}},serverTimestampPaths:[["wsReading","updatedAt"]]}]);
 assert.ok(Object.isFrozen(result.writes[0].fields.wsReading.state));
 assert.equal(record.revision,1);assert.equal(record.state.currentPage,null);
});
test("valid no-op does not change revision or timestamp; stale no-op still conflicts",()=>{
 assert.deepEqual(run({request:{...request,state:record.state}}).writes,[]);
 assert.throws(()=>run({request:{...request,state:record.state,expectedRevision:2}}),{code:"CONFLICT"});
});
test("update never enrolls, repairs or recreates an assignment",()=>{
 assert.throws(()=>run({observation:obs({assignment:null})}),{code:"NOT_FOUND"});
 assert.throws(()=>run({observation:obs({assignment:{title:"Legacy"}})}),{code:"CONFLICT"});
 for(const wsReading of [null,{...record,schemaVersion:2}])assert.throws(()=>run({observation:obs({assignment:{wsReading}})}),{code:"READ_ONLY"});
});
test("epoch, revision and activation fence reject stale intents",()=>{
 for(const wsReading of [{...record,assignmentEpoch:"fixture-epoch-000002"},{...record,revision:2}])assert.throws(()=>run({observation:obs({assignment:{wsReading}})}),{code:"CONFLICT"});
 assert.throws(()=>run({observation:obs({project:{...obs().project,workspaceActivationId:"activation-b"}})}),{code:"CONFLICT"});
});
test("paused, archived, deleting and fenced projects do not permit update",()=>{
 for(const status of ["paused","archived"])assert.throws(()=>run({observation:obs({project:{...obs().project,status}})}),{code:"READ_ONLY"});
 for(const patch of [{accountFence:{}},{projectFence:{}},{account:{purging:true}},{project:{...obs().project,deleting:true}},{project:{...obs().project,purging:"false"}}])assert.throws(()=>run({observation:obs(patch)}),{code:"NOT_FOUND"});
});
test("request and path cannot accept owner, timestamp or unknown state fields",()=>{
 for(const patch of [{uid:"bob"},{updatedAt:time},{path:["users","bob"]},{state:{...state,percent:30}},{expectedEpoch:"short"},{expectedRevision:0},{state:{...state,currentPage:101}}])assert.throws(()=>run({request:{...request,...patch}}),{code:"INVALID"});
 const paths=readingCommandPaths({actor,request,kind:"update"});
 assert.deepEqual(paths.assignment,["users","alice","projects","p","works","w"]);
 assert.throws(()=>readingCommandPaths({actor,request:{...request,ref:{...ref,projectId:"q"}},kind:"update"}),{code:"INVALID"});
});
test("unverified or unapproved fixture actor cannot produce an update plan",()=>{
 for(const patch of [{emailVerified:false},{allowed:false},{revocationChecked:false}])assert.throws(()=>run({actor:{...actor,...patch}}),{code:"UNAUTHENTICATED"});
});
test("exhausted revision cannot wrap around",()=>{
 assert.throws(()=>run({request:{...request,expectedRevision:Number.MAX_SAFE_INTEGER},observation:obs({assignment:{wsReading:{...record,revision:Number.MAX_SAFE_INTEGER}}})}),{code:"LIMIT"});
});
