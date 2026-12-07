import test from "node:test";
import assert from "node:assert/strict";
import {openAuthorizedReadingEditIntent as open} from "../js/workspace/application/authorized-reading-edit-intent.js";
import {planReadingEnrollment} from "../js/workspace/application/reading-persistence-contract.js";
const scope={scopeKind:"project",projectId:"p"},ref={kind:"workProject",...scope,id:"w"};
const epoch="fixture-epoch-000001",record=planReadingEnrollment(undefined,epoch,{seconds:1,nanoseconds:0}).record;
const state={role:"secondary",status:"reading",currentPage:20,totalPages:200};
function fixture(patch={}){
 const row={ref,projectStatus:"active",activationId:"activation-a",status:"ready",record,writable:false,...patch};
 const projection={readingGet:()=>row};
 return {identity:{uid:"alice",scope,environment:"emulator",synthetic:false,epoch:"lease-a"},current:projection,ended:false};
}
test("edit intent captures canonical base and prepares only explicit CAS fields",()=>{
 const session=fixture(),intent=open({session,ref});
 assert.equal(intent.getBase().revision,1);
 assert.deepEqual(intent.prepare(state),{scope,ref,expectedActivationId:"activation-a",expectedEpoch:epoch,expectedRevision:1,state});
 assert.equal(intent.save,undefined);assert.equal(session.current.readingGet().writable,false);
 assert.throws(()=>intent.prepare({...state,percent:10}),{code:"INVALID"});
});
test("refresh or revocation invalidates the form rather than rebasing its intent",()=>{
 const session=fixture(),intent=open({session,ref});
 session.current=fixture({record:{...record,revision:2}}).current;
 assert.throws(()=>intent.prepare(state),{code:"SESSION_ENDED"});
 const next=open({session,ref});assert.equal(next.prepare(state).expectedRevision,2);
 session.ended=true;assert.throws(()=>next.prepare(state),{code:"SESSION_ENDED"});
});
test("paused, incompatible or unenrolled readings cannot open an edit intent",()=>{
 for(const patch of [{projectStatus:"paused"},{projectStatus:"archived"},{status:"incompatible",record:null},{status:"unenrolled",record:null}])assert.throws(()=>open({session:fixture(patch),ref}),{code:"READ_ONLY"});
});
test("explicit close and synthetic session deny preparation",()=>{
 const session=fixture(),intent=open({session,ref});intent.close();
 assert.throws(()=>intent.getBase(),{code:"SESSION_ENDED"});
 assert.throws(()=>open({session:{...session,identity:{...session.identity,synthetic:true}},ref}),{code:"READ_ONLY"});
});
