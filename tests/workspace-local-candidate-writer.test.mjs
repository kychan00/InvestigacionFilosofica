import test from "node:test";
import assert from "node:assert/strict";
import {createLocalCandidateWriter} from "../js/workspace/application/local-candidate-writer.js";
const scope={scopeKind:"personal"},pageId="p";
const e=text=>({schemaVersion:1,kind:"editorCandidate",scope,pageId,source:"composition",fragments:[],compositionText:text});
function setup({delay=false,onChange}={}){
 let seq=0,broken=false;const writes=[],waiting=[],closed=[];
 const writer=createLocalCandidateWriter({scope,pageId,allocateId:()=> "id-"+(++seq),openJournal:id=>({async saveEditorCandidate(value,options){
  writes.push({id,value,options});if(delay)await new Promise(resolve=>waiting.push(resolve));
  if(broken)throw Error("storage");
  return {pageId,sessionId:id,revision:options.expectedRevision+1,versionId:"v-"+writes.length};
 },close(){closed.push(id);}}),onChange});
 return {writer,writes,waiting,closed,fail(v){broken=v;}};
}
test("updates of one episode coalesce with exact CAS",async()=>{
 const s=setup({delay:true});s.writer.offer(1,e("a"));await Promise.resolve();s.writer.offer(1,e("ab"));s.writer.offer(1,e("abc"));s.waiting[0]();
 for(let i=0;i<100&&s.waiting.length<2;i++)await Promise.resolve();
 assert.equal(s.waiting.length,2,"Second candidate transaction never started");s.waiting[1]();assert.equal(await s.writer.flush(),true);
 assert.equal(s.writes.length,2);assert.equal(s.writes[1].value.compositionText,"abc");assert.equal(s.writes[1].options.expectedVersionId,"v-1");
});
test("separate episodes retain separate persisted evidence",async()=>{
 const s=setup();s.writer.offer(1,e("a"));await s.writer.flush();s.writer.finish();s.writer.offer(2,e("b"));await s.writer.flush();
 assert.notEqual(s.writes[0].id,s.writes[1].id);assert.equal(s.writes[1].options.expectedRevision,0);assert.equal(await s.writer.close(),true);
});
test("storage failure blocks close and explicit retry retains candidate",async()=>{
 const s=setup();s.fail(true);s.writer.offer(1,e("a"));assert.equal(await s.writer.flush(),false);assert.equal(await s.writer.close(),false);s.fail(false);assert.equal(await s.writer.retry(),true);
});
test("revocation stops serial writes and returns latest unsaved evidence",async()=>{
 const s=setup({delay:true});s.writer.offer(1,e("a"));await Promise.resolve();s.writer.offer(1,e("ab"));
 const revoked=s.writer.suspendRevoked();s.waiting[0]();assert.equal((await revoked)[0].compositionText,"ab");assert.equal(s.writes.length,1);assert.equal(s.writer.offer(2,e("c")),false);
});

test("revocation retains sealed episode whose commit was already in flight",async()=>{
 const s=setup({delay:true});s.writer.offer(1,e("sealed"));await Promise.resolve();s.writer.finish();
 const revoked=s.writer.suspendRevoked();s.waiting[0]();
 assert.equal((await revoked)[0].compositionText,"sealed");assert.equal(s.writes.length,1);
});

test("preflight does not detach a pending candidate writer",async()=>{const s=setup();s.writer.offer(1,e("one"));assert.equal(s.writer.canDetach(),false);assert.equal(s.writer.detachSettled(),false);s.writer.offer(1,e("two"));await s.writer.flush();assert.equal(s.writer.canDetach(),true);assert.equal(s.writes.at(-1).value.compositionText,"two");});

test("deferred consent holds a completed IME episode until lease verification",async()=>{
 const s=setup();s.writer.offer(1,e("ἐπιστήμη"));await s.writer.flush();
 s.writer.holdEvidence(true);s.writer.finish();
 assert.equal((await s.writer.suspendRevoked())[0].compositionText,"ἐπιστήμη");
});
test("verified current lease releases completed held episodes without deleting disk",async()=>{
 const s=setup();s.writer.offer(1,e("text"));await s.writer.flush();s.writer.holdEvidence(true);s.writer.finish();s.writer.holdEvidence(false);
 assert.equal(s.writer.status().state,"idle");assert.equal(s.writes.length,1);
 assert.deepEqual(await s.writer.suspendRevoked(),[]);
});

test("flush cannot confirm a new candidate offered during final notification",async()=>{
 let s,armed=false,offered=false;
 s=setup({delay:true,onChange:status=>{
  if(armed&&!offered&&status.state==="protected"){offered=true;s.writer.offer(1,e("later"));}
 }});
 s.writer.offer(1,e("first"));const first=s.writer.flush();await Promise.resolve();
 armed=true;s.waiting[0]();
 assert.equal(await first,false);assert.equal(offered,true);
 for(let i=0;i<100&&s.waiting.length<2;i++)await Promise.resolve();
 assert.equal(s.waiting.length,2);const latest=s.writer.flush();s.waiting[1]();
 assert.equal(await latest,true);assert.equal(s.writes.at(-1).value.compositionText,"later");
});
