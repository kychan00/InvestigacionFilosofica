import test from "node:test";
import assert from "node:assert/strict";
import {prepareLocalEditorCandidate,readLocalEditorCandidate,EDITOR_CANDIDATE_BYTES} from "../js/workspace/application/local-editor-candidate.js";
import {createLocalDraftJournal,createLocalDraftLifecycle} from "../js/workspace/application/local-draft-journal.js";
const scope={scopeKind:"personal"},pageId="p";
const node=(id,text)=>({type:"paragraph",attrs:{blockId:id},content:[{type:"text",text,marks:[{type:"link",attrs:{href:"https://example.invalid/private"}}]}]});
const doc=(...content)=>({type:"doc",content});
const baseJson=doc(node("a","unchanged"),node("b","base"));
const make=(text="候補",extra={})=>prepareLocalEditorCandidate({scope,pageId,source:"composition",baseJson,candidateJson:doc(node("a","unchanged"),node("b",text)),...extra});
function memory(){
 let seq=0;const raw=new Map(),port={async transact(uid,decide){const {next,result}=decide(raw.get(uid)??null);if(next===null)raw.delete(uid);else raw.set(uid,next);return result;}};
 const id=()=> "id-"+(++seq),l=createLocalDraftLifecycle({port,uid:"A",isAuthorized:()=>true,allocateEpoch:id});
 const j=(epoch,sessionId="candidate",owner=scope)=>createLocalDraftJournal({port,uid:"A",scope:owner,sessionId,enabled:true,consentEpoch:epoch,isAuthorized:()=>true,allocateVersionId:id});
 return {l,j,raw};
}
test("candidate keeps changed plain text only, not unchanged content or link attributes",()=>{
 const e=make();assert.deepEqual(e.fragments,[{blockId:"b",text:"候補"}]);assert.equal(e.kind,"editorCandidate");assert.ok(Object.isFrozen(e.fragments[0]));assert.doesNotMatch(JSON.stringify(e),/unchanged|example.invalid/);
});
test("IME event text may survive before a model transaction; no candidate for empty evidence",()=>{
 assert.equal(make("base"),null);
 const e=make("base",{compositionText:"é"});assert.deepEqual(e.fragments,[]);assert.equal(e.compositionText,"é");
});
test("rejects oversized or incompatible evidence without truncation",()=>{
 assert.throws(()=>make("漢".repeat(EDITOR_CANDIDATE_BYTES)),{code:"LIMIT"});
 assert.throws(()=>readLocalEditorCandidate({...make(),source:"rejected",compositionText:"x"},scope,pageId),{code:"INVALID"});
 assert.throws(()=>readLocalEditorCandidate(make(),scope,"other"),{code:"INVALID"});
});
test("rejected candidate with no canonical block identity remains manual evidence",()=>{
 const e=make("x",{source:"rejected",candidateJson:doc(node(null,"rejected"))});assert.deepEqual(e.fragments,[{blockId:null,text:"rejected"}]);
});
test("candidate CAS isolated from text and structure methods; explicit discard only",async()=>{
 const s=memory(),lease=await s.l.activate({confirmed:true}),j=s.j(lease.epoch),first=await j.saveEditorCandidate(make());
 assert.deepEqual(await j.list(pageId),[]);assert.deepEqual(await j.listStructures(pageId),[]);
 const next=await j.saveEditorCandidate(make("次"),{expectedRevision:first.revision,expectedVersionId:first.versionId});
 const cmd={pageId,sourceSessionId:"candidate",expectedRevision:next.revision,expectedVersionId:next.versionId,reason:"discardReviewed"};
 await assert.rejects(j.remove(cmd),{code:"CONFLICT"});await assert.rejects(j.removeStructure(cmd),{code:"CONFLICT"});
 assert.throws(()=>j.removeEditorCandidate({...cmd,reason:"confirmedByCaller"}),{code:"INVALID"});
 await assert.rejects(j.removeEditorCandidate({...cmd,expectedRevision:first.revision,expectedVersionId:first.versionId}),{code:"CONFLICT"});
 assert.equal((await j.listEditorCandidates(pageId))[0].evidence.fragments[0].text,"次");
 assert.equal(await j.removeEditorCandidate(cmd),true);
});
test("account privacy preview and purge include candidate evidence and revoke lease",async()=>{
 const s=memory(),lease=await s.l.activate({confirmed:true}),j=s.j(lease.epoch);await j.saveEditorCandidate(make());
 assert.deepEqual(await s.j(lease.epoch,"other",{scopeKind:"project",projectId:"q"}).listEditorCandidates(pageId),[]);
 const p=await s.l.preview({kind:"account"});assert.equal(p.plan.entries[0].kind,"editorCandidate");assert.equal(p.evidence[0].evidence.fragments[0].text,"候補");
 await s.l.finalize(p.plan,{choice:"purge",confirmed:true});await assert.rejects(j.saveEditorCandidate(make()),{code:"READ_ONLY"});
});
