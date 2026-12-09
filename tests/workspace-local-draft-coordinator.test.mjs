import test from "node:test";
import assert from "node:assert/strict";
import {createBlockSaveController} from "../js/workspace/application/block-save-controller.js";
import {createLocalDraftJournal} from "../js/workspace/application/local-draft-journal.js";
import {createLocalDraftCoordinator} from "../js/workspace/application/local-draft-coordinator.js";
const scope={scopeKind:"personal"},payload=text=>({content:[{text}]});
const block=id=>({id,pageId:"p",type:"paragraph",typeVersion:1,status:"active",revision:1,payload:payload("base")});
const defer=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function setup({delayLocal=false,delayRemote=false,onChange}={}){
 let seq=0,raw=null,clock=0,timerId=0,localError=false;const timers=new Map(),writes=[],waiting=[],remote=[],local=[];
 const scheduler={now:()=>clock,set(fn,ms){timers.set(++timerId,{fn,ms});return timerId;},clear(id){timers.delete(id);}};
 const commit=op=>({status:"confirmed",block:{...block(op.blockId),revision:op.expectedRevision+1,lastOperationId:op.operationId,payload:op.payload}});
 const c=createBlockSaveController({scope,pageId:"p",confirmed:[block("a"),block("b")],allocateOperationId:()=>"op-"+(++seq),scheduler,session:{saveBlock(op){remote.push(op);if(!delayRemote)return commit(op);const d=defer();waiting.push({op,...d});return d.promise;},close(){}}});
 c.setAutoSaveEnabled(false);
 const port={async transact(uid,decide){
   if(localError)throw Error("quota");
   if(delayLocal){const d=defer();local.push(d);await d.promise;}
   const {next,result}=decide(raw);raw=next;writes.push(next);return result;
 }};
 const journal=createLocalDraftJournal({port,uid:"A",scope,sessionId:"tab",enabled:true,isAuthorized:()=>true,allocateVersionId:()=>"v-"+(++seq)});
 const coordinator=createLocalDraftCoordinator({controller:c,journal,sessionId:"tab",enabled:true,scheduler,onChange});
 return {c,coordinator,remote,waiting,local,writes,timers,get raw(){return raw;},setError(v){localError=v;},ack(i){waiting[i].resolve(commit(waiting[i].op));},entry(){return raw?JSON.parse(raw).entries[0]:null;}};
}
test("capture is opt-in and no network writes are initiated by recovery",async()=>{
 const s=setup();assert.equal(s.raw,null);s.c.stage("a",payload("draft"));assert.equal(s.coordinator.status().state,"pending");
 assert.equal(await s.coordinator.flush(),true);assert.equal(s.coordinator.status().state,"protected");assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"draft");assert.equal(s.remote.length,0);
 assert.throws(()=>createLocalDraftCoordinator({controller:s.c,journal:{},sessionId:"tab"}),{code:"INVALID"});
});
test("acknowledged exact operation cleans its local copy",async()=>{
 const s=setup();s.c.stage("a",payload("draft"));await s.coordinator.flush();
 assert.equal(await s.c.flush("a"),true);await s.coordinator.flush();assert.equal(s.raw,null);assert.equal(s.coordinator.status().state,"empty");
});
test("new draft survives older remote acknowledgement",async()=>{
 const s=setup({delayRemote:true});s.c.stage("a",payload("one"));const sent=s.c.flush("a");
 await s.coordinator.flush();assert.equal(s.entry().snapshot.blocks[0].operation.operationId,s.remote[0].operationId);
 s.c.stage("a",payload("two"));s.ack(0);await sent;await s.coordinator.flush();
 const b=s.entry().snapshot.blocks[0];assert.equal(b.baseRevision,2);assert.equal(b.draft.content[0].text,"two");assert.equal(b.operation,null);
});
test("one confirmed block is removed without deleting another draft",async()=>{
 const s=setup();s.c.stage("a",payload("one"));s.c.stage("b",payload("two"));await s.coordinator.flush();
 await s.c.flush("a");await s.coordinator.flush();assert.deepEqual(s.entry().snapshot.blocks.map(b=>b.blockId),["b"]);
});
test("unknown acknowledgement retains sent operation and latest draft",async()=>{
 const s=setup({delayRemote:true});s.c.stage("a",payload("one"));const sent=s.c.flush("a");s.c.stage("a",payload("two"));
 s.waiting[0].reject(Object.assign(Error("lost"),{code:"ACK_UNKNOWN"}));await sent;await s.coordinator.flush();
 const b=s.entry().snapshot.blocks[0];assert.equal(b.operation.payload.content[0].text,"one");assert.equal(b.draft.content[0].text,"two");assert.equal(b.state,"error");
});
test("return to original content does not silently discard unconfirmed recovery evidence",async()=>{
 const s=setup();s.c.stage("a",payload("draft"));await s.coordinator.flush();s.c.stage("a",payload("base"));
 await s.coordinator.flush();assert.equal(s.coordinator.status().retainedBlocks,1);assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"draft");
});
test("serial writer coalesces edits arriving during a local commit",async()=>{
 const s=setup({delayLocal:true});s.c.stage("a",payload("one"));const flush=s.coordinator.flush();await Promise.resolve();
 assert.equal(s.local.length,1);s.c.stage("a",payload("two"));s.c.stage("a",payload("three"));s.local[0].resolve();
 for(let i=0;i<100&&s.local.length<2;i++)await Promise.resolve();
 assert.equal(s.local.length,2,"Second local transaction never started");s.local[1].resolve();assert.equal(await flush,true);
 assert.equal(s.local.length,2);assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"three");
});
test("storage failure is visible, no false protected state, explicit retry works",async()=>{
 const s=setup();s.c.stage("a",payload("one"));await s.coordinator.flush();s.setError(true);s.c.stage("a",payload("two"));
 assert.equal(await s.coordinator.flush(),false);assert.equal(s.coordinator.status().state,"error");assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"one");
 assert.equal(await s.coordinator.close(),false);s.setError(false);assert.equal(await s.coordinator.retry(),true);assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"two");
});
test("close flushes, retains evidence, unsubscribes and never sends remotely",async()=>{
 const s=setup();s.c.stage("a",payload("draft"));assert.equal(await s.coordinator.close(),true);assert.equal(s.coordinator.status().state,"closed");
 s.c.stage("a",payload("later"));assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"draft");assert.equal(s.remote.length,0);
});
test("subscriber failures cannot change remote acknowledgement",async()=>{
 const s=setup();const unsubscribe=s.c.subscribe(()=>{throw Error("observer");});s.c.stage("a",payload("one"));assert.equal(await s.c.flush("a"),true);unsubscribe();await s.coordinator.flush();assert.equal(s.raw,null);
});

test("settled coordinator detaches after policy revocation without further journal writes",async()=>{
 const s=setup();s.c.stage("a",payload("retained"));await s.coordinator.flush();const before=s.writes.length;
 assert.equal(s.coordinator.detachSettled(),true);s.c.stage("a",payload("later"));assert.equal(s.writes.length,before);assert.equal(s.coordinator.status().state,"closed");
});
test("unsettled coordinator exposes immutable recovery evidence and refuses detach",async()=>{
 const s=setup();s.c.stage("a",payload("pending"));assert.equal(s.coordinator.detachSettled(),false);
 const evidence=s.coordinator.recoverySnapshot();assert.equal(evidence.blocks[0].draft.content[0].text,"pending");assert.equal(Object.isFrozen(evidence.blocks[0].draft),true);
 assert.equal(await s.coordinator.flush(),true);assert.equal(s.coordinator.detachSettled(),true);
});

test("revoked coordinator returns even previously protected evidence without writing again",async()=>{
 const s=setup();s.c.stage("a",payload("protected"));await s.coordinator.flush();const before=s.writes.length;
 const e=await s.coordinator.suspendRevoked();assert.equal(e.blocks[0].draft.content[0].text,"protected");
 assert.equal(s.coordinator.status().state,"closed");assert.equal(await s.coordinator.flush(),false);
 s.c.stage("a",payload("later"));assert.equal(s.writes.length,before);assert.equal(s.remote.length,0);
});
test("revocation stops serial drain after in-flight commit and preserves latest edit",async()=>{
 const s=setup({delayLocal:true});s.c.stage("a",payload("one"));const pending=s.coordinator.flush();await Promise.resolve();
 s.c.stage("a",payload("two"));const revoked=s.coordinator.suspendRevoked();s.local[0].resolve();
 assert.equal(await pending,false);const e=await revoked;assert.equal(e.blocks[0].draft.content[0].text,"two");
 assert.equal(s.local.length,1);assert.equal(s.coordinator.status().state,"closed");
});
test("revocation can detach a failed writer with evidence",async()=>{
 const s=setup();s.c.stage("a",payload("failed"));s.setError(true);assert.equal(await s.coordinator.flush(),false);
 const e=await s.coordinator.suspendRevoked();assert.equal(e.blocks[0].draft.content[0].text,"failed");assert.equal(await s.coordinator.retry(),false);
});

test("detach preflight leaves a pending coordinator subscribed and writable",async()=>{const s=setup();s.c.stage("a",payload("one"));assert.equal(s.coordinator.canDetach(),false);assert.equal(s.coordinator.detachSettled(),false);s.c.stage("a",payload("two"));await s.coordinator.flush();assert.equal(s.coordinator.canDetach(),true);assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"two");});

test("local flush does not confirm a new draft staged during settlement notification",async()=>{
 let s,armed=false,staged=false;
 s=setup({delayLocal:true,onChange:status=>{
  if(armed&&!staged&&status.state==="protected"){staged=true;s.c.stage("a",payload("later"));}
 }});
 s.c.stage("a",payload("first"));const first=s.coordinator.flush();await Promise.resolve();
 armed=true;s.local[0].resolve();
 assert.equal(await first,false);assert.equal(staged,true);assert.equal(s.coordinator.status().state,"pending");
 const latest=s.coordinator.flush();await Promise.resolve();assert.equal(s.local.length,2);
 s.local[1].resolve();assert.equal(await latest,true);
 assert.equal(s.entry().snapshot.blocks[0].draft.content[0].text,"later");
});
