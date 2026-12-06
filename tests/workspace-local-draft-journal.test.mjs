import test from "node:test";
import assert from "node:assert/strict";
import {createLocalDraftJournal,DRAFT_REVIEW_AGE_MS,DRAFT_JOURNAL_BYTES} from "../js/workspace/application/local-draft-journal.js";
const scope={scopeKind:"project",projectId:"p"},payload=text=>({content:[{text}]});
function memory(){
 const map=new Map();
 return {map,port:{async transact(uid,decide){const {next,result}=decide(map.get(uid)??null);if(next===null)map.delete(uid);else map.set(uid,next);return result;}}};
}
const snapshot=(text="draft",s=scope)=>({schemaVersion:1,pageId:"a",scope:s,blocks:[{blockId:"b",baseRevision:1,type:"paragraph",typeVersion:1,confirmed:payload("base"),draft:payload(text),operation:{operationId:"sent",blockId:"b",expectedRevision:1,payload:payload("sent text")},state:"error"}]});
const journal=(m,extra={})=>createLocalDraftJournal({port:m.port,uid:"A",scope,sessionId:"tab1",enabled:true,isAuthorized:()=>true,now:()=>10,...extra});
test("default is disabled and unauthorized scope does not touch the port",()=>{
 const m=memory(),j=journal(m,{enabled:false});assert.throws(()=>j.list("a"),{code:"READ_ONLY"});
 assert.throws(()=>journal(m,{isAuthorized:()=>false}).save(snapshot()),{code:"READ_ONLY"});assert.equal(m.map.size,0);
});
test("new session reads evidence without replaying sent operation",async()=>{
 const m=memory();await journal(m).save(snapshot());const [e]=await journal(m,{sessionId:"tab2"}).list("a");
 assert.equal(e.evidence.requiresReview,true);assert.equal(e.evidence.drafts[0].originalOperation.operationId,"sent");assert.equal(e.evidence.drafts[0].draft.content[0].text,"draft");
});
test("isolation by owner, project and page",async()=>{
 const m=memory();await journal(m).save(snapshot());
 assert.deepEqual(await journal(m,{uid:"B"}).list("a"),[]);
 assert.deepEqual(await journal(m,{scope:{scopeKind:"project",projectId:"other"}}).list("a"),[]);
 assert.deepEqual(await journal(m).list("other"),[]);
});
test("independent tabs retain separate drafts",async()=>{
 const m=memory();await journal(m).save(snapshot("one"));await journal(m,{sessionId:"tab2"}).save(snapshot("two"));
 const entries=await journal(m).list("a");assert.equal(entries.length,2);assert.deepEqual(entries.map(e=>e.evidence.drafts[0].draft.content[0].text),["one","two"]);
});
test("stale save and late ack cannot remove newer local content",async()=>{
 const m=memory(),j=journal(m),first=await j.save(snapshot("one"));await j.save(snapshot("two"),{expectedRevision:1,expectedVersionId:first.versionId});
 await assert.rejects(j.save(snapshot("old"),{expectedRevision:1,expectedVersionId:first.versionId}),{code:"CONFLICT"});
 await assert.rejects(j.remove({pageId:"a",sourceSessionId:"tab1",expectedRevision:1,expectedVersionId:first.versionId,reason:"confirmedByCaller"}),{code:"CONFLICT"});
 assert.equal((await j.list("a"))[0].evidence.drafts[0].draft.content[0].text,"two");
});
test("review age is visible and never deletes evidence automatically",async()=>{
 const m=memory();await journal(m).save(snapshot());const j=journal(m,{now:()=>10+DRAFT_REVIEW_AGE_MS});
 assert.equal((await j.list("a"))[0].reviewAgeExceeded,true);
 const [entry]=await j.list("a");await j.remove({pageId:"a",sourceSessionId:"tab1",expectedRevision:1,expectedVersionId:entry.versionId,reason:"discardReviewed"});assert.equal(m.map.size,0);
});
test("invalid payload, scope and operation revision fail before storage",()=>{
 const m=memory(),j=journal(m);assert.throws(()=>j.save(snapshot("x",{scopeKind:"personal"})));
 const s=snapshot();s.blocks[0].operation.expectedRevision=2;assert.throws(()=>j.save(s));assert.equal(m.map.size,0);
});
test("corrupt or future-version local record is not overwritten",async()=>{
 const m=memory();m.map.set("A",'{"schemaVersion":2,"uid":"A","entries":[]}');
 await assert.rejects(journal(m).save(snapshot()),{code:"INVALID"});assert.match(m.map.get("A"),/"schemaVersion":2/);
});
test("quota rejection leaves previous record intact",async()=>{
 const m=memory(),j=journal(m),first=await j.save(snapshot());const prior=m.map.get("A");
 const s=snapshot();s.blocks=Array.from({length:180},(_,i)=>({...snapshot("x".repeat(15000)).blocks[0],blockId:"b"+i,confirmed:payload("y".repeat(15000)),operation:null,state:"dirty"}));
 await assert.rejects(j.save(s,{expectedRevision:1,expectedVersionId:first.versionId}),{code:"LIMIT"});assert.equal(m.map.get("A"),prior);assert.ok(prior.length<DRAFT_JOURNAL_BYTES);
});
test("revocation before a queued transaction prevents access",async()=>{
 const m=memory();let allowed=true;let release;
 const j=journal(m,{isAuthorized:()=>allowed,port:{transact(uid,decide){return new Promise((resolve,reject)=>{release=()=>m.port.transact(uid,decide).then(resolve,reject);});}}});
 const pending=j.save(snapshot());allowed=false;release();await assert.rejects(pending,{code:"READ_ONLY"});assert.equal(m.map.size,0);
});
test("closed journal rejects future access",()=>{const j=journal(memory());j.close();assert.throws(()=>j.list("a"),{code:"READ_ONLY"});});
test("old confirmation cannot erase recreated journal entry at same revision",async()=>{
 const m=memory(),j=journal(m),old=await j.save(snapshot("old"));
 await j.remove({pageId:"a",sourceSessionId:"tab1",expectedRevision:old.revision,expectedVersionId:old.versionId,reason:"discardReviewed"});
 const fresh=await j.save(snapshot("new"));
 assert.equal(fresh.revision,old.revision);assert.notEqual(fresh.versionId,old.versionId);
 await assert.rejects(j.remove({pageId:"a",sourceSessionId:"tab1",expectedRevision:old.revision,expectedVersionId:old.versionId,reason:"confirmedByCaller"}),{code:"CONFLICT"});
 assert.equal((await j.list("a"))[0].evidence.drafts[0].draft.content[0].text,"new");
});

test("500-block journal page is decoded in one batch preserving order and evidence",async()=>{
 const m=memory(),j=journal(m),s=snapshot();
 s.blocks=Array.from({length:500},(_,i)=>({...snapshot("draft "+i).blocks[0],blockId:"b"+i,operation:null,state:"dirty"}));
 await j.save(s);const [entry]=await j.list("a");assert.equal(entry.evidence.drafts.length,500);
 assert.deepEqual(entry.evidence.drafts.map(d=>d.blockId),s.blocks.map(b=>b.blockId));
 assert.equal(entry.evidence.drafts[499].draft.content[0].text,"draft 499");
});
test("duplicate version identities in persisted account fail closed",async()=>{
 const m=memory(),j=journal(m);await j.save(snapshot());const original=JSON.parse(m.map.get("A"));
 original.entries.push({...original.entries[0],sessionId:"other"});const corrupt=JSON.stringify(original);m.map.set("A",corrupt);
 await assert.rejects(j.list("a"),{code:"INVALID"});assert.equal(m.map.get("A"),corrupt);
});
test("decoded evidence is isolated from returned data and unrelated scopes",async()=>{
 const m=memory(),j=journal(m);await j.save(snapshot());
 const foreign={scopeKind:"project",projectId:"other"};await journal(m,{scope:foreign}).save(snapshot("other",foreign));
 const [entry]=await j.list("a");assert.ok(Object.isFrozen(entry.evidence.drafts[0].draft));
 assert.equal(entry.evidence.drafts[0].draft.content[0].text,"draft");assert.equal((await j.list("a")).length,1);
});
