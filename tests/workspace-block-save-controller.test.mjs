import test from "node:test";
import assert from "node:assert/strict";
import {createBlockSaveController} from "../js/workspace/application/block-save-controller.js";
import {createMemoryWorkspaceRepository} from "../js/workspace/application/memory-workspace-repository.js";
const scope={scopeKind:"personal"},payload=text=>({content:[{text}]});
const block=(id="b")=>({id,pageId:"page",rank:id==="b"?1024:2048,revision:1,status:"active",schemaVersion:1,type:"paragraph",typeVersion:1,payload:payload("original")});
function fakeTime(){
 let now=0,seq=0;const timers=new Map();
 return {now:()=>now,set(fn,ms){timers.set(++seq,{fn,at:now+ms});return seq;},clear(id){timers.delete(id);},
  async advance(ms){const end=now+ms;while(true){const next=[...timers].filter(([,t])=>t.at<=end).sort((a,b)=>a[1].at-b[1].at)[0];if(!next)break;now=next[1].at;timers.delete(next[0]);next[1].fn();await Promise.resolve();await Promise.resolve();}now=end;},count:()=>timers.size};
}
const deferred=()=>{let resolve,reject;const promise=new Promise((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
function setup({delay=false,onChange}={}){
 const repo=createMemoryWorkspaceRepository({synthetic:true,roots:[{uid:"A",scope,status:"active",workspaceVersion:1,pages:[{id:"page",title:"Page",parentPageId:null,rank:1024,status:"active",revision:1}],blocks:[block(),block("c")]}],clock:()=>123});
 const raw=repo.connect({uid:"A",emailVerified:true},scope),clock=fakeTime(),calls=[],waiting=[];let seq=0;
 const session={saveBlock(op){calls.push(op);if(!delay)return raw.saveBlock(op);const d=deferred();waiting.push({op,...d});return d.promise;},close:()=>raw.close()};
 const c=createBlockSaveController({session,scope,pageId:"page",confirmed:raw.readPage("page").blocks,allocateOperationId:()=>"op-"+(++seq),scheduler:clock,onChange});
 return {c,repo,raw,clock,calls,waiting,complete(i){waiting[i].resolve(raw.saveBlock(waiting[i].op));}};
}
const state=(c,id="b")=>c.status().blocks.find(b=>b.id===id).state;
test("debounce coalesces rapid edits into one block CAS",async()=>{const {c,clock,calls}=setup();c.stage("b",payload("a"));await clock.advance(1000);c.stage("b",payload("ab"));await clock.advance(1249);assert.equal(calls.length,0);await clock.advance(1);assert.equal(calls.length,1);assert.equal(calls[0].payload.content[0].text,"ab");assert.equal(state(c),"confirmed");});
test("sustained editing flushes by ten seconds",async()=>{const {c,clock,calls}=setup();for(let i=0;i<10;i++){c.stage("b",payload(String(i)));await clock.advance(1000);}assert.equal(calls.length,1);assert.equal(calls[0].payload.content[0].text,"9");});
test("no-op edit and return to confirmed text do not write",async()=>{const {c,clock,calls}=setup();c.stage("b",payload("original"));c.stage("b",payload("draft"));c.stage("b",payload("original"));await clock.advance(12000);assert.equal(calls.length,0);assert.equal(c.status().pending,0);});
test("new draft survives acknowledgement and gets a new base revision",async()=>{const s=setup({delay:true}),{c,calls}=s;c.stage("b",payload("first"));const a=c.flush("b");c.stage("b",payload("second"));s.complete(0);assert.equal(await a,true);assert.equal(state(c),"dirty");assert.equal(c.comparison("b").draft.content[0].text,"second");const b=c.flush("b");assert.equal(calls[1].expectedRevision,2);s.complete(1);await b;assert.equal(c.status().pending,0);});
test("return to old confirmed content during flight is a new pending change",async()=>{const s=setup({delay:true}),{c}=s;c.stage("b",payload("first"));const a=c.flush("b");c.stage("b",payload("original"));s.complete(0);await a;assert.equal(state(c),"dirty");assert.equal(c.comparison("b").draft.content[0].text,"original");});
test("one operation in flight per page; explicit flush cannot race",async()=>{const s=setup({delay:true}),{c,calls}=s;c.stage("b",payload("a"));c.stage("c",payload("b"));const a=c.flush("b");assert.equal(await c.flush("c"),false);assert.equal(calls.length,1);s.complete(0);await a;const b=c.flush("c");s.complete(1);await b;assert.equal(c.status().pending,0);});
test("offline keeps exact operation and never loops",async()=>{const {c,repo,clock,calls}=setup();repo.control.setOffline(true);c.stage("b",payload("draft"));assert.equal(await c.flush("b"),false);assert.equal(state(c),"offline");await clock.advance(60000);assert.equal(calls.length,1);repo.control.setOffline(false);await c.retry("b");assert.equal(calls[0].operationId,calls[1].operationId);assert.equal(state(c),"confirmed");});
test("lost acknowledgement retries same operation without incrementing revision again",async()=>{const {c,repo,raw,calls}=setup();repo.control.loseNextAcknowledgement();c.stage("b",payload("saved"));await c.flush("b");assert.equal(state(c),"error");assert.equal(raw.readPage("page").blocks[0].revision,2);await c.retry("b");assert.equal(calls[0].operationId,calls[1].operationId);assert.equal(raw.readPage("page").blocks[0].revision,2);});
test("conflict preserves draft and requires explicit comparison and apply",async()=>{const {c,repo,raw,clock,calls}=setup();const other=repo.connect({uid:"A",emailVerified:true},scope);other.saveBlock({operationId:"other",blockId:"b",expectedRevision:1,payload:payload("remote")});c.stage("b",payload("mine"));await c.flush("b");assert.equal(state(c),"conflict");assert.equal(await c.retry("b"),false);const remote=raw.readPage("page").blocks[0];c.resolveConflict("b",{remote,choice:"keepDraft"});c.stage("b",payload("mine revised"));await clock.advance(15000);assert.equal(calls.length,1);assert.equal(state(c),"reviewed");await c.applyReviewed("b");assert.equal(raw.readPage("page").blocks[0].payload.content[0].text,"mine revised");});
test("explicit remote choice discards conflicted draft",async()=>{const {c,repo,raw}=setup();repo.connect({uid:"A",emailVerified:true},scope).saveBlock({operationId:"other",blockId:"b",expectedRevision:1,payload:payload("remote")});c.stage("b",payload("mine"));await c.flush("b");c.resolveConflict("b",{remote:raw.readPage("page").blocks[0],choice:"useRemote"});assert.equal(c.status().pending,0);assert.equal(c.comparison("b").confirmed.payload.content[0].text,"remote");});
test("unverifiable acknowledgement retains operation and draft",async()=>{const s=setup({delay:true}),{c,waiting}=s;c.stage("b",payload("mine"));const a=c.flush("b");waiting[0].resolve({status:"confirmed",block:{...block(),revision:2,lastOperationId:"wrong"}});assert.equal(await a,false);assert.equal(c.comparison("b").operation.operationId,"op-1");assert.equal(c.comparison("b").draft.content[0].text,"mine");assert.equal(c.status().pending,1);});
test("session close refuses pending and invalidates late completion after explicit discard",async()=>{let changes=0;const s=setup({delay:true,onChange:()=>changes++}),{c,waiting,clock}=s;c.stage("b",payload("mine"));const a=c.flush("b");assert.equal(c.close(),false);assert.equal(c.pendingSnapshot().blocks.length,1);assert.equal(c.close({discardPending:true}),true);const before=changes;waiting[0].resolve({status:"confirmed",block:{...block(),revision:2,lastOperationId:"op-1",payload:payload("mine")}});assert.equal(await a,false);assert.equal(changes,before);assert.equal(clock.count(),0);assert.equal(c.status().closed,true);});
test("invalid draft payload is rejected without replacing valid draft",()=>{const {c}=setup();c.stage("b",payload("valid"));assert.throws(()=>c.stage("b",{content:[{text:"x",marks:[{type:"link",href:"javascript:alert(1)"}]}]}));assert.equal(c.comparison("b").draft.content[0].text,"valid");});
test("observer exception never changes confirmed result",async()=>{const {c}=setup({onChange:()=>{throw Error("UI");}});c.stage("b",payload("saved"));assert.equal(await c.flush("b"),true);assert.equal(state(c),"confirmed");});

test("paused autosave preserves deadlines and permits explicit flush",async()=>{const {c,clock,calls}=setup();c.stage("b",payload("draft"));c.setAutoSaveEnabled(false);await clock.advance(20000);assert.equal(calls.length,0);assert.equal(clock.count(),0);assert.equal(await c.flush("b"),true);c.stage("c",payload("later"));await clock.advance(20000);assert.equal(calls.length,1);c.setAutoSaveEnabled(true);await clock.advance(0);assert.equal(calls.length,2);assert.equal(c.status().pending,0);});
test("pause during flight retains later draft until resumed, no duplicate write",async()=>{const s=setup({delay:true}),{c,clock,calls}=s;c.stage("b",payload("first"));await clock.advance(1250);c.setAutoSaveEnabled(false);c.stage("b",payload("second"));s.complete(0);await clock.advance(20000);assert.equal(calls.length,1);assert.equal(c.comparison("b").draft.content[0].text,"second");c.setAutoSaveEnabled(true);await clock.advance(0);assert.equal(calls.length,2);assert.equal(calls[1].expectedRevision,2);s.complete(1);await clock.advance(0);assert.equal(c.status().pending,0);});
test("pause and resume never automatically retry a conflict",async()=>{const {c,repo,clock,calls}=setup();repo.connect({uid:"A",emailVerified:true},scope).saveBlock({operationId:"other",blockId:"b",expectedRevision:1,payload:payload("remote")});c.stage("b",payload("local"));await clock.advance(1250);assert.equal(state(c),"conflict");c.setAutoSaveEnabled(false);c.setAutoSaveEnabled(true);await clock.advance(20000);assert.equal(calls.length,1);assert.equal(c.comparison("b").draft.content[0].text,"local");});

test("closed controller does not publish a stale notification to later observers",()=>{
 const events=[],{c}=setup({onChange:()=>events.push("ui")});
 c.subscribe(()=>{events.push("first");c.close({discardPending:true});});
 c.subscribe(()=>events.push("late"));
 c.stage("b",payload("draft"));
 assert.deepEqual(events,["first"]);assert.equal(c.status().closed,true);
});
test("reentrant stage publishes only the current state to subsequent observers",()=>{
 const {c}=setup(),seen=[];let once=false;
 c.subscribe(()=>{if(!once){once=true;c.stage("c",payload("second"));}});
 c.subscribe(status=>seen.push(status.pending));
 c.stage("b",payload("first"));
 assert.deepEqual(seen,[2]);assert.equal(c.status().pending,2);
});
