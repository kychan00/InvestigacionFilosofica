import test from "node:test";
import assert from "node:assert/strict";
import {createLocalDraftJournal,createLocalDraftLifecycle} from "../js/workspace/application/local-draft-journal.js";
const personal={scopeKind:"personal"},project={scopeKind:"project",projectId:"p"},other={scopeKind:"project",projectId:"other"};
const account={kind:"account"},target=scope=>({kind:"scope",scope});
const payload=text=>({content:[{text}]});
const snapshot=(scope,text="draft")=>({schemaVersion:1,pageId:"page",scope,blocks:[{blockId:"block",baseRevision:1,type:"paragraph",typeVersion:1,confirmed:payload("base"),draft:payload(text),operation:null,state:"dirty"}]});
function setup(){
 const map=new Map();let seq=0,allowed=true,accountAllowed=true,scopeAllowed=true;
 const port={async transact(uid,decide){const {next,result}=decide(map.get(uid)??null);if(next===null)map.delete(uid);else map.set(uid,next);return result;}};
 const id=()=> "id-"+(++seq);
 const lifecycle=(uid="A")=>createLocalDraftLifecycle({port,uid,isAuthorized:(owner,t)=>allowed&&owner===uid&&(t.kind==="account"?accountAllowed:scopeAllowed),allocateEpoch:id});
 const journal=(scope,epoch=null,uid="A",sessionId="tab")=>createLocalDraftJournal({port,uid,scope,sessionId,enabled:true,isAuthorized:()=>allowed,consentEpoch:epoch,allocateVersionId:id,now:()=>10});
 return {map,port,lifecycle,journal,setAllowed(v){allowed=v;},setAccount(v){accountAllowed=v;},setScope(v){scopeAllowed=v;}};
}
test("consent is explicit; legacy copies are preserved on first activation",async()=>{
 const s=setup(),old=s.journal(personal);await old.save(snapshot(personal));
 const l=s.lifecycle();assert.deepEqual(await l.inspect(),{enabled:false,epoch:null});
 assert.throws(()=>l.activate(),{code:"INVALID"});
 const lease=await l.activate({confirmed:true});
 assert.equal(lease.enabled,true);await assert.rejects(old.list("page"),{code:"READ_ONLY"});
 assert.equal((await s.journal(personal,lease.epoch).list("page")).length,1);
});
test("managed journal cannot read or write without the current epoch",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true});
 await assert.rejects(s.journal(project).save(snapshot(project)),{code:"READ_ONLY"});
 await assert.rejects(s.journal(project,"wrong").list("page"),{code:"READ_ONLY"});
 await s.journal(project,lease.epoch).save(snapshot(project));
});
test("retain revokes all old sessions but keeps evidence for future explicit consent",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true}),j=s.journal(project,lease.epoch);await j.save(snapshot(project));
 const {plan}=await l.preview(account);const result=await l.finalize(plan,{choice:"retain",confirmed:true});
 assert.equal(result.retained,1);assert.equal(result.policy.enabled,false);
 await assert.rejects(j.list("page"),{code:"READ_ONLY"});
 await assert.rejects(j.save(snapshot(project)),{code:"READ_ONLY"});
 const next=await l.activate({expectedEpoch:result.policy.epoch,confirmed:true});assert.notEqual(next.epoch,lease.epoch);
 assert.equal((await s.journal(project,next.epoch).list("page")).length,1);
});
test("project purge preserves other scopes and accounts and fences stale writers",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true});
 const p=s.journal(project,lease.epoch),q=s.journal(other,lease.epoch);await p.save(snapshot(project));await q.save(snapshot(other));
 await s.journal(personal,null,"B").save(snapshot(personal,"foreign"));
 const {plan,evidence}=await l.preview(target(project));assert.equal(evidence.length,1);assert.deepEqual(evidence[0].scope,project);
 const done=await l.finalize(plan,{choice:"purge",confirmed:true});assert.equal(done.removed,1);assert.equal(done.retained,1);
 await assert.rejects(p.save(snapshot(project)),{code:"READ_ONLY"});await assert.rejects(q.list("page"),{code:"READ_ONLY"});
 const next=await l.activate({expectedEpoch:done.policy.epoch,confirmed:true});
 assert.equal((await s.journal(project,next.epoch).list("page")).length,0);
 assert.equal((await s.journal(other,next.epoch).list("page")).length,1);
 assert.equal((await s.journal(personal,null,"B").list("page")).length,1);
});
test("account purge retains only a content-free disabled fence",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true});await s.journal(project,lease.epoch).save(snapshot(project,"private content"));
 const {plan}=await l.preview(account),done=await l.finalize(plan,{choice:"purge",confirmed:true});
 assert.equal(done.retained,0);assert.equal(done.removed,1);
 assert.deepEqual(JSON.parse(s.map.get("A")),{schemaVersion:1,uid:"A",entries:[],policy:done.policy});
 await assert.rejects(s.journal(project).save(snapshot(project)),{code:"READ_ONLY"});
});
test("stale preview cannot erase new or changed local evidence",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true}),j=s.journal(project,lease.epoch);
 const old=await j.save(snapshot(project));const {plan}=await l.preview(account);
 await j.save(snapshot(project,"new"),{expectedRevision:old.revision,expectedVersionId:old.versionId});
 await assert.rejects(l.finalize(plan,{choice:"purge",confirmed:true}),{code:"CONFLICT"});
 assert.equal((await j.list("page"))[0].evidence.drafts[0].draft.content[0].text,"new");
});
test("finalize requires explicit choice and current account and scope authorization",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true});await s.journal(project,lease.epoch).save(snapshot(project));
 const {plan}=await l.preview(target(project));
 assert.throws(()=>l.finalize(plan,{choice:"purge"}),{code:"INVALID"});
 s.setAccount(false);assert.throws(()=>l.finalize(plan,{choice:"purge",confirmed:true}),{code:"READ_ONLY"});
 s.setAccount(true);s.setScope(false);assert.throws(()=>l.finalize(plan,{choice:"purge",confirmed:true}),{code:"READ_ONLY"});
});
test("stale activation cannot undo a more recent revocation",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true}),{plan}=await l.preview(account);
 await l.finalize(plan,{choice:"retain",confirmed:true});
 await assert.rejects(l.activate({expectedEpoch:lease.epoch,confirmed:true}),{code:"CONFLICT"});
});
test("last ordinary draft removal does not delete the managed consent fence",async()=>{
 const s=setup(),l=s.lifecycle(),lease=await l.activate({confirmed:true}),j=s.journal(project,lease.epoch);
 const r=await j.save(snapshot(project));
 await j.remove({pageId:"page",sourceSessionId:"tab",expectedRevision:r.revision,expectedVersionId:r.versionId,reason:"discardReviewed"});
 assert.deepEqual(await l.inspect(),lease);
});
test("revocation of in-memory authorization denies further lifecycle access",async()=>{
 const s=setup(),l=s.lifecycle();await l.activate({confirmed:true});s.setAllowed(false);
 assert.throws(()=>l.preview(account),{code:"READ_ONLY"});l.close();assert.throws(()=>l.inspect(),{code:"READ_ONLY"});
});
