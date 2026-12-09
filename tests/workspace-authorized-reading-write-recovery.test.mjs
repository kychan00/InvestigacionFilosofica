import test from "node:test";
import assert from "node:assert/strict";
import {createAuthorizedReadingWriteRecovery as create} from "../js/workspace/application/authorized-reading-write-recovery.js";
import {planReadingEnrollment} from "../js/workspace/application/reading-persistence-contract.js";
const scope={scopeKind:"project",projectId:"p"},ref={kind:"workProject",...scope,id:"w"};
const epoch="fixture-epoch-000001",base=planReadingEnrollment(undefined,epoch,{seconds:1,nanoseconds:0}).record;
const state={role:"primary",status:"reading",currentPage:20,totalPages:100};
const different={...state,currentPage:30};
const err=code=>Object.assign(Error("private detail"),{code});
function fixture({outcome="updated",next={...base,revision:2,state},patch={},write=null}={}){
 const observers=new Set(),calls=[];
 const projection=(record,patch={})=>({readingGet(){if(patch.missing)throw err("NOT_FOUND");return {ref,status:"ready",projectStatus:"active",activationId:"activation-a",record,...patch};}});
 const session={identity:{uid:"alice",scope,epoch:"lease",synthetic:false,environment:"emulator"},ended:false,current:projection(base),
  subscribeInvalidation(cb){observers.add(cb);return()=>observers.delete(cb);},
  invalidate(reason="data"){this.current=null;for(const cb of [...observers])cb(reason);},
  revoke(){this.ended=true;this.invalidate("owner");}};
 const refresh=async()=>{session.invalidate("refresh");session.current=projection(next,patch);};
 const recovery=create({session,refresh,write:async cmd=>{calls.push(cmd);if(write)return write(cmd);if(["updated","unchanged"].includes(outcome))return {status:outcome,requiresFreshRead:true};throw err(outcome);}});
 return {session,recovery,calls,refresh};
}
test("acknowledged save retires projection, requires fresh review and never resends",async()=>{
 const {session,recovery:r,calls}=fixture();r.begin(ref);assert.equal(await r.submit(state),"updated");
 assert.equal(session.current,null);assert.equal(r.phase,"awaitingReview");
 await assert.rejects(r.submit(state),{code:"CONFLICT"});
 const result=await r.review();assert.equal(result.status,"matchesIntent");assert.equal(result.historicalOutcome,"acknowledged");
 assert.equal(result.canEdit,false);assert.equal(calls.length,1);r.discard();assert.equal(r.phase,"idle");
});
test("conflict preserves base, intention and current; explicit new edit uses fresh CAS",async()=>{
 const {recovery:r,calls}=fixture({outcome:"CONFLICT",next:{...base,revision:2,state:different}});
 r.begin(ref);assert.equal(await r.submit(state),"CONFLICT");
 const result=await r.review();assert.deepEqual(result.base,base.state);assert.deepEqual(result.intended,state);assert.deepEqual(result.current,different);assert.equal(result.canEdit,true);
 assert.equal(r.reopen().revision,2);assert.equal(calls.length,1);
 await r.submit({...different,currentPage:40});assert.equal(calls[1].expectedRevision,2);assert.equal(calls[1].state.currentPage,40);
});
test("lost acknowledgment with matching state is not a historical receipt",async()=>{
 const {recovery:r,calls}=fixture({outcome:"ACK_UNKNOWN"});r.begin(ref);await r.submit(state);
 const result=await r.review();assert.equal(result.status,"matchesIntent");assert.equal(result.historicalOutcome,"notEstablished");
 assert.equal(result.canEdit,false);assert.throws(()=>r.reopen(),{code:"READ_ONLY"});assert.equal(calls.length,1);
});
test("recreated, absent, incompatible or reactivated assignment cannot receive old intention",async()=>{
 for(const options of [{next:{...base,assignmentEpoch:"fixture-epoch-000002"}},{patch:{missing:true}},{patch:{status:"incompatible",record:null}},{patch:{activationId:"activation-b"}}]){
  const {recovery:r}=fixture({outcome:"CONFLICT",...options});r.begin(ref);await r.submit(state);
  const result=await r.review();assert.equal(result.status,"assignmentUnavailable");assert.equal(result.current,null);assert.throws(()=>r.reopen(),{code:"READ_ONLY"});
 }
});
test("paused project and inconsistent same-revision observation block reopening",async()=>{
 for(const options of [{patch:{projectStatus:"paused"},next:{...base,revision:2,state:different}},{next:{...base,state:different}}]){
  const {recovery:r}=fixture({outcome:"CONFLICT",...options});r.begin(ref);await r.submit(state);
  assert.equal((await r.review()).canEdit,false);assert.throws(()=>r.reopen(),{code:"READ_ONLY"});
 }
});
test("failed fresh read preserves intention but invalidation retires published review",async()=>{
 const {session,refresh}=fixture();
 let failRead=true;const r=create({session,write:async()=>{throw err("ACK_UNKNOWN");},refresh:async()=>{if(failRead)throw err("OFFLINE");await refresh();}});
 r.begin(ref);await r.submit(state);assert.equal(await r.review(),null);assert.equal(r.phase,"awaitingReview");
 failRead=false;assert.deepEqual((await r.review()).intended,state);session.invalidate("offline");
 assert.equal(r.phase,"awaitingReview");assert.throws(()=>r.getReview(),{code:"CONFLICT"});
});
test("revocation during write discards intent and suppresses late response",async()=>{
 let finish;const {session,recovery:r,calls}=fixture({write:()=>new Promise(resolve=>{finish=resolve;})});
 r.begin(ref);const pending=r.submit(state);session.revoke();finish({status:"updated",requiresFreshRead:true});
 assert.equal(await pending,"closed");assert.equal(r.phase,"closed");assert.throws(()=>r.getReview(),{code:"SESSION_ENDED"});assert.equal(calls.length,1);
});
test("refresh invalidates unsubmitted editor and malformed acknowledgment stays ambiguous",async()=>{
 const {session,recovery:r,refresh,calls}=fixture({write:async()=>({status:"updated"})});
 r.begin(ref);await refresh();assert.equal(r.phase,"idle");await assert.rejects(r.submit(state),{code:"CONFLICT"});assert.equal(calls.length,0);
 r.begin(ref);assert.equal(await r.submit(different),"ACK_UNKNOWN");assert.equal(calls.length,1);r.close();
});

test("in-flight write retires current projection immediately and cannot be submitted twice",async()=>{
 let finish;
 const {session,recovery:r,calls}=fixture({write:()=>new Promise(resolve=>{finish=resolve;})});
 r.begin(ref);const flight=r.submit(state);
 assert.equal(session.current,null);assert.equal(r.phase,"saving");
 await assert.rejects(r.submit(different),{code:"CONFLICT"});
 assert.throws(()=>r.discard(),{code:"CONFLICT"});
 assert.equal(calls.length,1);finish({status:"updated",requiresFreshRead:true});await flight;
 assert.equal(r.phase,"awaitingReview");
});
test("acknowledged change followed by older revision is not a safe recovery base",async()=>{
 const {recovery:r}=fixture({next:base});
 r.begin(ref);await r.submit(state);
 const review=await r.review();assert.equal(review.status,"incompatibleBase");assert.equal(review.canEdit,false);
 assert.throws(()=>r.reopen(),{code:"READ_ONLY"});
});
test("revocation at pre-dispatch invalidation prevents dispatch",async()=>{
 const {session,recovery:r,calls}=fixture();
 session.subscribeInvalidation(()=>{if(!session.ended)session.revoke();});
 r.begin(ref);assert.equal(await r.submit(state),"closed");assert.equal(calls.length,0);
});
test("explicitly failed refresh cannot publish a recovery review",async()=>{
 const {session,refresh}=fixture();
 const r=create({session,write:async()=>{throw err("ACK_UNKNOWN");},refresh:async()=>{await refresh();return false;}});
 r.begin(ref);await r.submit(state);assert.equal(await r.review(),null);assert.equal(r.phase,"awaitingReview");
});
