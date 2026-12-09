import test from "node:test";
import assert from "node:assert/strict";
import {prepareLocalStructure,readLocalStructure,compareLocalStructure} from "../js/workspace/application/local-structure-recovery.js";
import {createLocalDraftJournal,createLocalDraftLifecycle} from "../js/workspace/application/local-draft-journal.js";
const scope={scopeKind:"project",projectId:"p"},payload=text=>({content:[{text}]});
const b={id:"b",pageId:"page",rank:1024,revision:1,schemaVersion:1,status:"active",type:"paragraph",typeVersion:1,payload:payload("abc")};
const op={operationId:"op",pageId:"page",expectedStructureRevision:1,expectedRevisions:[{id:"b",revision:1}],intent:{kind:"split",id:"b",newId:"c",offset:1}};
const make=()=>prepareLocalStructure({op,scope,records:[b],structureRevision:1});
const page=(blocks=[b],structureRevision=1)=>({page:{id:"page"},visible:true,writable:true,blocks,structureRevision});
function memory(){
 let n=0;const data=new Map(),port={async transact(uid,decide){const {next,result}=decide(data.get(uid)??null);if(next===null)data.delete(uid);else data.set(uid,next);return result;}};
 const id=()=> "id-"+(++n);
 const lifecycle=createLocalDraftLifecycle({port,uid:"A",isAuthorized:()=>true,allocateEpoch:id});
 const journal=(epoch,sessionId="struct",owner=scope,uid="A")=>createLocalDraftJournal({port,uid,scope:owner,sessionId,consentEpoch:epoch,enabled:true,isAuthorized:()=>true,allocateVersionId:id});
 return {lifecycle,journal,data};
}
test("prepare split captures only affected blocks and revision vector",()=>{
 const e=make();assert.equal(e.changes.length,2);assert.equal(e.changes.find(c=>c.after.id==="c").after.payload.content[0].text,"bc");assert.ok(Object.isFrozen(e.changes[0].after));assert.deepEqual(e.operation,op);
});
test("read rejects mismatched scope, revisions and missing new block",()=>{
 const e=make();assert.throws(()=>readLocalStructure(e,{scopeKind:"personal"},"page"),{code:"INVALID"});
 assert.throws(()=>readLocalStructure({...e,changes:e.changes.filter(c=>c.after.id!=="c")},scope,"page"),{code:"INVALID"});
 assert.throws(()=>readLocalStructure({...e,changes:e.changes.map(c=>({...c,after:{...c.after,revision:99}}))},scope,"page"),{code:"INVALID"});
});
test("read-back comparison never authorizes replay",()=>{
 const e=make();assert.deepEqual(compareLocalStructure(e,page(),scope),{state:"matchesBase",canReplay:false});
 const applied=e.changes.map(c=>({...c.after,lastOperationId:"op"}));
 assert.deepEqual(compareLocalStructure(e,page(applied,2),scope),{state:"matchesApplied",canReplay:false});
 assert.equal(compareLocalStructure(e,page(applied.map(b=>({...b,lastOperationId:"other"})),2),scope).state,"different");
 assert.equal(compareLocalStructure(e,{...page(),writable:false},scope).state,"unavailable");
});
test("structure entries are separate from text entries and immutable",async()=>{
 const s=memory(),lease=await s.lifecycle.activate({confirmed:true}),j=s.journal(lease.epoch);
 const ack=await j.saveStructure(make());assert.deepEqual(await j.list("page"),[]);
 const [entry]=await s.journal(lease.epoch,"next").listStructures("page");assert.equal(entry.versionId,ack.versionId);assert.equal(entry.evidence.operation.operationId,"op");
 await assert.rejects(j.saveStructure(make()),{code:"CONFLICT"});
 const cmd={pageId:"page",sourceSessionId:"struct",expectedRevision:ack.revision,expectedVersionId:ack.versionId,reason:"discardReviewed"};
 await assert.rejects(j.remove(cmd),{code:"CONFLICT"});assert.equal(await j.removeStructure(cmd),true);
});
test("structure records share account quota and consent fence and are scoped",async()=>{
 const s=memory(),lease=await s.lifecycle.activate({confirmed:true}),j=s.journal(lease.epoch);await j.saveStructure(make());
 assert.deepEqual(await s.journal(lease.epoch,"other",{scopeKind:"personal"}).listStructures("page"),[]);
 const preview=await s.lifecycle.preview({kind:"scope",scope});assert.equal(preview.plan.entries[0].kind,"structure");assert.equal(preview.evidence[0].evidence.operation.operationId,"op");
 const r=await s.lifecycle.finalize(preview.plan,{choice:"purge",confirmed:true});assert.equal(r.removed,1);
 await assert.rejects(j.saveStructure(make()),{code:"READ_ONLY"});
});
test("no-op is not evidence of applied operation",()=>{
 const e=prepareLocalStructure({op:{...op,intent:{kind:"move",id:"b",beforeId:null}},scope,records:[b],structureRevision:1});
 assert.equal(e.changes.length,0);assert.equal(compareLocalStructure(e,page(),scope).state,"matchesBase");
});

test("forged subset of split changes cannot match the original base or applied state",()=>{
 const e=make(),subset={...e,changes:e.changes.filter(c=>c.before===null)};
 assert.equal(compareLocalStructure(subset,page(),scope).state,"different");
 const forged=[b,...subset.changes.map(c=>({...c.after,lastOperationId:"op"}))];
 assert.equal(compareLocalStructure(subset,page(forged,2),scope).state,"different");
});
test("operation target must belong to the original revision vector",()=>{
 const e=make();assert.throws(()=>readLocalStructure({...e,operation:{...op,intent:{...op.intent,id:"missing"}}},scope,"page"),{code:"INVALID"});
});
test("malformed or duplicate remote records are unavailable, not matching evidence",()=>{
 const e=make();assert.equal(compareLocalStructure(e,page([b,b]),scope).state,"unavailable");
 assert.equal(compareLocalStructure(e,page([null]),scope).state,"unavailable");
});
