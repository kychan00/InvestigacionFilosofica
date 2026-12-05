import test from "node:test";
import assert from "node:assert/strict";
import {previewJournalRecovery,sameJournalRecovery,previewJournalDiscard,reviewedJournalDiscard} from "../js/workspace/application/local-draft-review.js";
const scope={scopeKind:"personal"},payload=text=>({content:[{text}]});
const d={sourcePageId:"p",sourceBlockId:"b",pageId:"p",blockId:"b",type:"paragraph",typeVersion:1,baseRevision:1,confirmed:payload("base"),draft:payload("draft"),originalOperation:{operationId:"old",blockId:"b",expectedRevision:1,payload:payload("sent")},originalState:"error"};
const entry={pageId:"p",sessionId:"old-tab",revision:1,versionId:"version",evidence:{sourceScope:scope,targetScope:scope,requiresReview:true,uncertain:null,drafts:[d]}};
const page={page:{id:"p"},visible:true,writable:true,structureRevision:1,blocks:[{id:"b",pageId:"p",status:"active",type:"paragraph",typeVersion:1,revision:1,payload:payload("base")}]};
const preview=(e=entry,p=page)=>previewJournalRecovery({entry:e,blockId:"b",page:p,scope});
test("journal review preserves original operation as evidence, not command",()=>{const p=preview();assert.equal(p.comparison.state,"sameBase");assert.equal(p.comparison.source.originalOperation.operationId,"old");assert.equal(p.comparison.canStage,true);});
test("remote and journal revisions invalidate reviewed identity",()=>{const p=preview();assert.equal(sameJournalRecovery(p,preview()),true);assert.equal(sameJournalRecovery(p,preview({...entry,versionId:"next"})),false);assert.equal(sameJournalRecovery(p,preview(entry,{...page,structureRevision:2})),false);assert.equal(sameJournalRecovery(p,preview(entry,{...page,blocks:[{...page.blocks[0],revision:2,payload:payload("other")}]})),false);});
test("already present and inaccessible blocks cannot be staged",()=>{assert.equal(preview(entry,{...page,blocks:[{...page.blocks[0],payload:payload("draft")}]}).comparison.canStage,false);assert.equal(preview(entry,{...page,writable:false}).comparison.canStage,false);assert.equal(preview(entry,{...page,blocks:[]}).comparison.canStage,false);});
test("reject mismatched page and duplicate records",()=>{assert.throws(()=>preview({...entry,pageId:"other"}),{code:"INVALID"});assert.throws(()=>preview(entry,{...page,blocks:[...page.blocks,...page.blocks]}),{code:"INVALID"});});
const discard=(e=entry,p=page,currentSessionId="current")=>previewJournalDiscard({entry:e,page:p,scope,currentSessionId});
test("discard reviews every block in the historical entry",()=>{
 const e={...entry,evidence:{...entry.evidence,drafts:[d,{...d,sourceBlockId:"c",blockId:"c",originalOperation:null}]}};
 const p={...page,blocks:[{...page.blocks[0],payload:payload("draft")}]};
 const plan=discard(e,p);assert.equal(plan.comparisons.length,2);assert.equal(plan.remaining,1);
 assert.deepEqual(plan.comparisons.map(c=>c.state),["alreadyPresent","unavailable"]);
});
test("discard rejects active session and non-writable page",()=>{
 assert.throws(()=>discard(entry,page,"old-tab"),{code:"INVALID"});
 assert.throws(()=>discard(entry,{...page,writable:false}),{code:"INVALID"});
});
test("discard requires explicit confirmation even if all content already present",()=>{
 const p={...page,blocks:[{...page.blocks[0],payload:payload("draft")}]},plan=discard(entry,p);
 assert.equal(plan.remaining,0);assert.throws(()=>reviewedJournalDiscard(plan,plan),{code:"INVALID"});
 assert.deepEqual(reviewedJournalDiscard(plan,plan,{confirmed:true}),{pageId:"p",sourceSessionId:"old-tab",expectedRevision:1,expectedVersionId:"version",reason:"discardReviewed"});
});
test("changed remote content or journal identity requires new discard review",()=>{
 const plan=discard();
 for(const next of [discard({...entry,versionId:"new"}),discard(entry,{...page,blocks:[{...page.blocks[0],revision:2,payload:payload("new")}]})]){
  assert.throws(()=>reviewedJournalDiscard(plan,next,{confirmed:true}),{code:"CONFLICT"});
 }
});
test("discard explicit decision is local only even with pending blocks",()=>{
 const plan=discard();assert.equal(plan.remaining,1);assert.equal(reviewedJournalDiscard(plan,discard(),{confirmed:true}).reason,"discardReviewed");
});
