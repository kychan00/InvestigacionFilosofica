import test from "node:test";
import assert from "node:assert/strict";
import {createEmulatorNotebookReadSession,createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {prepareNotebookCitation} from "../js/workspace/application/notebook-citation-capture.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"};
const w={id:"w",title:"Obra ficticia",authors:[{name:"Autor ficticio"}],year:1900,type:"book"};
const n={id:"n",...newResearchNote(w,{type:"quote",body:"  Literal ficticio.\n  ",locator:{type:"page",value:"8"}})};
const noteRef={kind:"note",...scope,id:"n"};
const part=records=>({fromCache:false,hasPendingWrites:false,records});
const project=()=>({id:"p",exists:true,deleting:false,fromCache:false,hasPendingWrites:false});
function setup({personal=false,readTimeoutMs=15000}={}){
 let context={uid,emailVerified:true,epoch:"a"},change=null,stops=0,bundle={uid,epoch:"a",projectId:personal?null:"p",library:part([w]),
  projectBefore:personal?null:project(),projectAfter:personal?null:project(),works:personal?null:part([w]),notes:personal?null:part([n])};
 const calls=[],reasons=[];
 const driver={environment:"emulator",readContext:()=>context,subscribeOwnerChange(cb){change=cb;return()=>{stops++;change=null;};},
  readBundle:async(request,options)=>{calls.push({request,...options});return bundle;}};
 const session=createEmulatorNotebookReadSession({uid,scope:personal?{scopeKind:"personal"}:scope,driver,readTimeoutMs,onInvalidate:r=>reasons.push(r)});
 return {session,driver,calls,reasons,patch:v=>{bundle={...bundle,...v};},owner:(v,notify=true)=>{context={...context,...v};if(notify)change?.();},stops:()=>stops};
}
test("emulator port requests only canonical owner collections, bounded without writes",async()=>{
 const {session,calls}=setup(),p=await session.read();
 assert.deepEqual(calls[0].request.paths,{library:["users","alice","library"],project:["users","alice","projects","p"],works:["users","alice","projects","p","works"],notes:["users","alice","projects","p","notes"]});
 assert.equal(calls[0].request.limit,2001);assert.equal(p.identity.synthetic,false);assert.equal(p.identity.environment,"emulator");
 assert.equal(p.resolve(noteRef).body,n.body);assert.equal(p.citationEvidence(noteRef).noteRevision,null);
 assert.equal(p.resolve({...noteRef,projectId:"other"}),null);
 assert.throws(()=>prepareNotebookCitation({projection:p,noteRef}),{code:"INVALID"});
 assert.equal(session.current,p);session.destroy();assert.throws(()=>p.entries("noteRef"),{code:"SESSION_ENDED"});
});
test("personal scope requests only private library and rejects project data",async()=>{
 const {session,calls,patch}=setup({personal:true});const p=await session.read();
 assert.deepEqual(calls[0].request.paths,{library:["users","alice","library"],project:null,works:null,notes:null});
 assert.equal(p.entries("workRef").length,1);assert.equal(p.entries("noteRef").length,0);
 patch({notes:part([n])});await assert.rejects(session.read(),{code:"INVALID"});assert.equal(session.current,null);
});
test("cached, pending and over-limit collection responses fail closed",async()=>{
 const {session,patch}=setup();const p=await session.read();
 patch({library:{...part([w]),fromCache:true}});await assert.rejects(session.read(),{code:"OFFLINE"});
 assert.throws(()=>p.resolve(noteRef),{code:"SESSION_ENDED"});assert.equal(session.current,null);
 patch({library:{...part([w]),hasPendingWrites:true}});await assert.rejects(session.read(),{code:"OFFLINE"});
 patch({library:part(Array.from({length:2001},()=>w))});await assert.rejects(session.read(),{code:"LIMIT"});
});
test("project missing, deleting or unconfirmed at either boundary denies entire bundle",async()=>{
 const {session,patch}=setup();
 for(const field of ["projectBefore","projectAfter"]){
  for(const value of [{...project(),exists:false},{...project(),deleting:true},{...project(),fromCache:true},{...project(),id:"q"}]){
   patch({projectBefore:project(),projectAfter:project(),[field]:value});
   await assert.rejects(session.read(),{code:"NOT_FOUND"});assert.equal(session.current,null);
  }
 }
});
test("wrong owner, epoch or project in response cannot be projected",async()=>{
 const {session,patch}=setup();
 for(const fields of [{uid:"bob"},{epoch:"b"},{projectId:"q"}]){
  patch({uid,epoch:"a",projectId:"p",...fields});await assert.rejects(session.read(),{code:"CONFLICT"});
 }
});
test("owner notification terminates lease, even when UID is unchanged",async()=>{
 const {session,owner,stops,reasons}=setup();const p=await session.read();
 owner({});assert.equal(session.ended,true);assert.equal(stops(),1);
 assert.ok(reasons.includes("owner"));assert.throws(()=>p.resolve(noteRef),{code:"SESSION_ENDED"});
 owner({epoch:"a"});await assert.rejects(session.read(),{code:"SESSION_ENDED"});session.destroy();assert.equal(stops(),1);
});
test("silent owner change is checked at use, not only at read",async()=>{
 const {session,owner}=setup();const p=await session.read();owner({emailVerified:false},false);
 assert.throws(()=>p.citationEvidence(noteRef),{code:"SESSION_ENDED"});assert.equal(session.ended,true);
});
test("late read after invalidation or newer generation never becomes current",async()=>{
 const {session,driver}=setup();let finish,oldSignal;
 driver.readBundle=(request,{signal})=>{oldSignal=signal;return new Promise(resolve=>{finish=resolve;});};
 const pending=session.read();session.invalidate();assert.equal(oldSignal.aborted,true);
 finish({uid,epoch:"a",projectId:"p",projectBefore:project(),projectAfter:project(),library:part([w]),works:part([w]),notes:part([n])});
 await assert.rejects(pending,{code:"SESSION_ENDED"});assert.equal(session.current,null);
});
test("production or unverified driver rejected and synthetic factory stays synthetic-only",()=>{
 const {driver}=setup();
 assert.throws(()=>createEmulatorNotebookReadSession({uid,scope,driver:{...driver,environment:"production"}}),{code:"INVALID"});
 assert.throws(()=>createEmulatorNotebookReadSession({uid,scope,driver:{...driver,readContext:()=>({uid,emailVerified:false,epoch:"a"})}}),{code:"READ_ONLY"});
 assert.throws(()=>createNotebookProjection({uid,scope,snapshot:{synthetic:false,uid,projectId:"p",library:[w],works:[w],notes:[n]}}));
});

test("disconnect settles a non-cooperative SDK read before the SDK returns",async()=>{
 const {session,driver,reasons}=setup();let finish,signal;
 driver.readBundle=(request,options)=>{signal=options.signal;return new Promise(resolve=>{finish=resolve;});};
 const first=session.read(),rejected=assert.rejects(first,{code:"SESSION_ENDED"});
 session.disconnect();await rejected;assert.equal(signal.aborted,true);
 assert.equal(session.current,null);assert.equal(session.ended,false);assert.ok(reasons.includes("offline"));
 finish({uid,epoch:"a",projectId:"p",projectBefore:project(),projectAfter:project(),library:part([w]),works:part([w]),notes:part([n])});
 await Promise.resolve();assert.equal(session.current,null);session.destroy();
});
test("bounded deadline releases hung read and allows new confirmed read without stale overwrite",async()=>{
 const {session,driver,reasons}=setup({readTimeoutMs:10});const original=driver.readBundle;let finish,signal;
 driver.readBundle=(request,options)=>{signal=options.signal;return new Promise(resolve=>{finish=resolve;});};
 await assert.rejects(session.read(),{code:"OFFLINE"});
 assert.equal(signal.aborted,true);assert.equal(session.current,null);assert.ok(reasons.includes("readFailed"));
 driver.readBundle=original;const fresh=await session.read();
 finish({uid,epoch:"a",projectId:"p",projectBefore:project(),projectAfter:project(),library:part([]),works:part([]),notes:part([])});
 await Promise.resolve();assert.equal(session.current,fresh);assert.equal(fresh.resolve(noteRef).body,n.body);session.destroy();
});
test("old SDK rejection after superseding read cannot invalidate current generation",async()=>{
 const {session,driver}=setup();const original=driver.readBundle;let rejectOld;
 driver.readBundle=()=>new Promise((resolve,reject)=>{rejectOld=reject;});
 const old=session.read(),rejected=assert.rejects(old,{code:"SESSION_ENDED"});
 driver.readBundle=original;const latest=await session.read();await rejected;
 rejectOld(Error("late transport failure"));await Promise.resolve();
 assert.equal(session.current,latest);session.destroy();
});
