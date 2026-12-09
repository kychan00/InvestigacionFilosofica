import test from "node:test";
import assert from "node:assert/strict";
import {planTrustedReadingEnrollment as enroll,planTrustedReadingDetach as detach,inspectTrustedReading as inspect,readingCommandPaths} from "../js/workspace/application/reading-enrollment-plan.js";
import {planReadingEnrollment} from "../js/workspace/application/reading-persistence-contract.js";
const actor={uid:"alice",emailVerified:true,allowed:true,revocationChecked:true};
const scope={scopeKind:"project",projectId:"p"},ref={kind:"workProject",...scope,id:"w"};
const request={scope,ref,expectedActivationId:"activation-a"};
const epoch="fixture-epoch-000001",other="fixture-epoch-000002",time={seconds:1800000000,nanoseconds:0};
const record=planReadingEnrollment(undefined,epoch,time).record;
const obs=(patch={})=>({account:{},accountFence:null,project:{workspaceVersion:1,treeRevision:1,status:"active",workspaceActivationId:"activation-a"},projectFence:null,assignment:{title:"Obra",addedAt:time},...patch});
const run=(patch={})=>enroll({actor,request,observation:obs(),candidateEpoch:epoch,...patch});
const remove=(patch={})=>detach({actor,request:{...request,expectedEpoch:epoch,expectedRevision:1},observation:obs({assignment:{wsReading:record}}),...patch});
test("trusted enrollment plans only blank map update at derived path and nested timestamp",()=>{
 const result=run();
 assert.equal(result.authorized,false);assert.equal(result.requiresFreshRead,true);assert.equal(result.requiresSingleTransaction,true);
 assert.deepEqual(result.writes,[{method:"update",path:["users","alice","projects","p","works","w"],fields:{wsReading:{schemaVersion:1,assignmentEpoch:epoch,revision:1,state:{role:null,status:null,currentPage:null,totalPages:null}}},serverTimestampPaths:[["wsReading","updatedAt"]]}]);
 assert.ok(Object.isFrozen(result.writes[0].fields.wsReading.state));
});
test("enrollment accepts no caller epoch, UID, draft, revision or timestamp",()=>{
 for(const patch of [{uid:"bob"},{candidateEpoch:other},{state:{}},{expectedRevision:1},{updatedAt:time}])assert.throws(()=>run({request:{...request,...patch}}),{code:"INVALID"});
});
test("identity must be verified authorized and revocation checked",()=>{
 for(const patch of [{allowed:false},{emailVerified:false},{revocationChecked:false}])assert.throws(()=>run({actor:{...actor,...patch}}),{code:"UNAUTHENTICATED"});
 assert.throws(()=>run({actor:{...actor,uid:"../bob"}}),{code:"INVALID"});
});
test("project and library references cannot escape scope",()=>{
 for(const r of [{...ref,projectId:"q"},{kind:"workLibrary",scopeKind:"library",id:"w"},{...ref,id:"__reserved__"}])assert.throws(()=>run({request:{...request,ref:r}}),{code:"INVALID"});
});
test("account and project fences must be explicitly observed absent",()=>{
 for(const key of ["accountFence","projectFence"])for(const value of [undefined,{}, {state:"completed"}])assert.throws(()=>run({observation:obs({[key]:value})}),{code:"NOT_FOUND"});
 assert.throws(()=>run({observation:obs({account:null})}),{code:"NOT_FOUND"});
});
test("missing assignment or deleting project cannot enroll",()=>{
 for(const patch of [{assignment:null},{project:null},{project:{...obs().project,deleting:true}},{project:{...obs().project,purging:true}},{account:{purging:true}}])assert.throws(()=>run({observation:obs(patch)}),{code:"NOT_FOUND"});
});
test("only active activated project can enroll",()=>{
 for(const status of ["paused","archived"])assert.throws(()=>run({observation:obs({project:{...obs().project,status}})}),{code:"READ_ONLY"});
 assert.throws(()=>run({observation:obs({project:{...obs().project,workspaceActivationId:"activation-b"}})}),{code:"CONFLICT"});
 assert.throws(()=>run({observation:obs({project:{status:"active"}})}),{code:"READ_ONLY"});
});
test("existing map is not reset; unknown and null maps are not normalized",()=>{
 assert.deepEqual(run({observation:obs({assignment:{wsReading:record}}),candidateEpoch:other}).writes,[]);
 for(const wsReading of [null,{...record,schemaVersion:2}])assert.throws(()=>run({observation:obs({assignment:{wsReading}})}),{code:"READ_ONLY"});
});
test("invalid candidate epoch cannot initialize and request cannot restore old state",()=>{
 assert.throws(()=>run({candidateEpoch:"short"}),{code:"INVALID"});
 const fresh=run({candidateEpoch:other}).writes[0].fields.wsReading;
 assert.equal(fresh.assignmentEpoch,other);assert.equal(fresh.revision,1);assert.equal(fresh.state.currentPage,null);
});
test("guarded detach plans only exact assignment delete, not note or bibliography",()=>{
 const plan=remove();
 assert.equal(plan.authorized,false);assert.deepEqual(plan.writes,[{method:"delete",path:["users","alice","projects","p","works","w"]},{method:"update",path:["users","alice","projects","p"],fields:{},serverTimestampFields:["updatedAt"]}]);
});
test("guarded detach rejects recreated assignment, changed revision and absent enrollment",()=>{
 for(const assignment of [{wsReading:{...record,assignmentEpoch:other}},{wsReading:{...record,revision:2}},{title:"Legacy"}])assert.throws(()=>remove({observation:obs({assignment})}),{code:"CONFLICT"});
});
test("guarded detach permits archived legacy lifecycle but checks project activation and fences",()=>{
 assert.equal(remove({observation:obs({project:{...obs().project,status:"archived"},assignment:{wsReading:record}})}).writes.length,2);
 assert.throws(()=>remove({observation:obs({projectFence:{},assignment:{wsReading:record}})}),{code:"NOT_FOUND"});
 assert.throws(()=>remove({request:{...request,expectedActivationId:"activation-b",expectedEpoch:epoch,expectedRevision:1}}),{code:"CONFLICT"});
});

test("inspection distinguishes missing, unenrolled and editable persisted reading",()=>{
 const read=observation=>inspect({actor,request,observation});
 assert.deepEqual(read(obs({assignment:null})),{status:"missing",record:null,writable:false,canEnroll:false,historicalOutcome:"notEstablished"});
 assert.deepEqual(read(obs()),{status:"unenrolled",record:null,writable:false,canEnroll:true,historicalOutcome:"notEstablished"});
 assert.equal(read(obs({assignment:{wsReading:record}})).writable,true);
 assert.equal(read(obs({assignment:{wsReading:record}})).canEnroll,false);
 for(const status of ["paused","archived"]){
  const project={...obs().project,status};
  assert.equal(read(obs({project})).canEnroll,false);
  assert.equal(read(obs({project,assignment:{wsReading:record}})).writable,false);
 }
});
test("trusted command derives five exact paths and rejects caller-supplied route",()=>{
 const paths=readingCommandPaths({actor,request,kind:"inspect"});
 assert.deepEqual(paths,{account:["users","alice"],accountFence:["workspaceAccountLifecycle","alice"],project:["users","alice","projects","p"],projectFence:["users","alice","workspaceLifecycle","project-p"],assignment:["users","alice","projects","p","works","w"]});
 assert.ok(Object.isFrozen(paths.assignment));
 assert.throws(()=>readingCommandPaths({actor,request:{...request,path:["users","bob"]},kind:"inspect"}),{code:"INVALID"});
});
