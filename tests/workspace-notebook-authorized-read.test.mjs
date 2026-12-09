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
function setup({personal=false,readTimeoutMs=15000,includeReadings=false,includeReadingBibliography=false}={}){
 let context={uid,emailVerified:true,epoch:"a"},change=null,stops=0,bundle={uid,epoch:"a",projectId:personal?null:"p",library:part([w]),
  projectBefore:personal?null:project(),projectAfter:personal?null:project(),works:personal?null:part([w]),notes:personal?null:part([n])};
 const calls=[],reasons=[];
 const driver={environment:"emulator",readContext:()=>context,subscribeOwnerChange(cb){change=cb;return()=>{stops++;change=null;};},
  readBundle:async(request,options)=>{calls.push({request,...options});return bundle;}};
 const session=createEmulatorNotebookReadSession({uid,scope:personal?{scopeKind:"personal"}:scope,driver,readTimeoutMs,includeReadings,includeReadingBibliography,onInvalidate:r=>reasons.push(r)});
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

const readingRoot=(patch={})=>({...project(),readingRoot:{workspaceVersion:1,workspaceActivationId:"activation-a",status:"active",...patch}});
const persisted={schemaVersion:1,assignmentEpoch:"fixture-epoch-000001",revision:3,state:{role:"primary",status:"reading",currentPage:30,totalPages:120},updatedAt:{seconds:100,nanoseconds:0}};
const workRef={kind:"workProject",...scope,id:"w"};
function readingSetup(){
 const h=setup({includeReadings:true});
 h.patch({includeReadings:true,projectBefore:readingRoot(),projectAfter:readingRoot(),works:part([{...w,wsReading:persisted},{...w,id:"legacy"},{...w,id:"future",wsReading:{...persisted,schemaVersion:2,secret:"not retained"}}])});
 return h;
}
test("opt-in readings expose only assigned works, known progress and incompatible diagnostic",async()=>{
 const {session,calls}=readingSetup(),p=await session.read();
 assert.equal(calls[0].request.includeReadings,true);
 assert.equal(p.readingList().length,3);
 const row=p.readingGet(workRef);
 assert.equal(row.progress.percent,25);assert.equal(row.record.revision,3);assert.equal(row.writable,false);
 assert.equal(p.readingGet({...workRef,id:"legacy"}).status,"unenrolled");
 assert.equal(p.readingGet({...workRef,id:"legacy"}).progress,null);
 assert.equal(p.readingGet({...workRef,id:"future"}).status,"incompatible");
 assert.equal(p.readingGet({...workRef,id:"future"}).record,null);
 assert.equal(JSON.stringify(p.readingList()).includes("not retained"),false);
 assert.deepEqual(p.readingIssues(),[{id:"future",reason:"incompatibleReading"}]);
 assert.throws(()=>p.readingGet({kind:"workLibrary",scopeKind:"library",id:"w"}),{code:"INVALID"});
 assert.throws(()=>p.readingGet({...workRef,projectId:"q"}),{code:"INVALID"});
 assert.equal(p.citationEvidence(noteRef).literal,n.body);
 session.destroy();
});
test("reading capability is absent by default and rejected for personal scope",async()=>{
 const {session,calls}=setup(),p=await session.read();
 assert.equal(Object.hasOwn(calls[0].request,"includeReadings"),false);
 assert.equal(p.readingList,undefined);session.destroy();
 assert.throws(()=>setup({personal:true,includeReadings:true}),{code:"INVALID"});
});
test("reading response without capability or stable activation and status fails closed",async()=>{
 const h=readingSetup();const previous=await h.session.read();
 h.patch({includeReadings:false});await assert.rejects(h.session.read(),{code:"INVALID"});
 assert.throws(()=>previous.readingList(),{code:"SESSION_ENDED"});
 h.patch({includeReadings:true,projectAfter:readingRoot({workspaceActivationId:"activation-b"})});
 await assert.rejects(h.session.read(),{code:"CONFLICT"});
 h.patch({projectAfter:readingRoot({status:"paused"})});await assert.rejects(h.session.read(),{code:"CONFLICT"});
 h.patch({projectAfter:readingRoot({workspaceVersion:2})});await assert.rejects(h.session.read(),{code:"READ_ONLY"});
 assert.equal(h.session.current,null);h.session.destroy();
});
test("refresh removes detached readings and revokes prior projection",async()=>{
 const h=readingSetup(),old=await h.session.read();
 h.patch({works:part([]),projectBefore:readingRoot({status:"paused"}),projectAfter:readingRoot({status:"paused"})});
 const next=await h.session.read();assert.equal(next.readingList().length,0);
 assert.throws(()=>old.readingGet(workRef),{code:"SESSION_ENDED"});
 assert.equal(next.citationEvidence(noteRef).sourceAvailable,false);
 h.owner({emailVerified:false},false);assert.throws(()=>next.readingList(),{code:"SESSION_ENDED"});
});
test("reading projection denies cached and duplicate assignments without truncating",async()=>{
 const h=readingSetup();
 h.patch({works:{...part([w]),fromCache:true}});await assert.rejects(h.session.read(),{code:"OFFLINE"});
 h.patch({works:part([w,w])});await assert.rejects(h.session.read(),{code:"INVALID"});
 h.patch({works:part(Array.from({length:2001},()=>w))});await assert.rejects(h.session.read(),{code:"LIMIT"});h.session.destroy();
});

const privateSheet={id:"w",edition:{year:2020,publisher:"Editorial privada"},bibliography:{kind:"book",authors:"QA, A.",title:"Edición privada"}};
function bibliographySetup(){
 const h=setup({includeReadings:true,includeReadingBibliography:true});
 const works=part([{...w,wsReading:persisted,publisher:"Editorial registrada"},{...w,id:"other"}]);
 const observations=[{id:"w",exists:true,record:privateSheet},{id:"other",exists:false,record:null}];
 h.patch({includeReadings:true,includeReadingBibliography:true,projectBefore:readingRoot(),projectAfter:readingRoot(),works,worksAfter:works,bibliographies:part(observations)});
 return h;
}
test("authorized bibliography is opt-in, exact-ID and separate from historical notes",async()=>{
 const h=bibliographySetup(),p=await h.session.read();
 assert.equal(h.calls[0].request.includeReadingBibliography,true);
 const row=p.readingBibliographyGet(workRef);
 assert.equal(row.registered.source.year,1900);assert.equal(row.privateRecord.fields.edition.year,2020);
 assert.equal(row.privateStatus,"available");assert.equal(row.consultation,"notEstablished");
 assert.equal(p.readingBibliographyGet({...workRef,id:"other"}).privateStatus,"absent");
 assert.throws(()=>p.readingBibliographyGet({...workRef,id:"unassigned"}),{code:"NOT_FOUND"});
 assert.equal(p.citationEvidence(noteRef).literal,n.body);
 h.session.destroy();assert.throws(()=>p.readingBibliographyList(),{code:"SESSION_ENDED"});
});
test("bibliographic coverage rejects extra, missing, duplicate and mismatched identities",async()=>{
 const h=bibliographySetup(),valid={id:"w",exists:true,record:privateSheet},other={id:"other",exists:false,record:null};
 for(const rows of [[valid],[valid,valid],[valid,{...other,id:"unassigned"}],[{...valid,record:{...privateSheet,id:"other"}},other]]){
  h.patch({bibliographies:part(rows)});await assert.rejects(h.session.read(),{code:"INVALID"});
 }
 h.session.destroy();
});
test("changed assignments during private reads fail closed and revoke previous bibliography",async()=>{
 const h=bibliographySetup(),p=await h.session.read();
 h.patch({worksAfter:part([{...w,wsReading:persisted,publisher:"Changed"},{...w,id:"other"}])});
 await assert.rejects(h.session.read(),{code:"CONFLICT"});
 assert.throws(()=>p.readingBibliographyGet(workRef),{code:"SESSION_ENDED"});
 assert.equal(h.session.current,null);h.session.destroy();
});
test("bibliography budget never silently truncates and cache never substitutes confirmed read",async()=>{
 const h=bibliographySetup(),works=part(Array.from({length:201},(_,i)=>({...w,id:"w"+i})));
 h.patch({works,worksAfter:works});await assert.rejects(h.session.read(),{code:"LIMIT"});
 const j=bibliographySetup();j.patch({bibliographies:{...part([]),fromCache:true}});
 await assert.rejects(j.session.read(),{code:"OFFLINE"});h.session.destroy();j.session.destroy();
});
test("incompatible private record is not replaced with registered metadata",async()=>{
 const h=bibliographySetup();
 h.patch({bibliographies:part([{id:"w",exists:true,record:{id:"w",incompatible:true}},{id:"other",exists:false,record:null}])});
 const p=await h.session.read(),row=p.readingBibliographyGet(workRef);
 assert.equal(row.privateStatus,"incompatible");assert.equal(row.privateRecord,null);
 assert.deepEqual(p.readingBibliographyIssues(),[{id:"w",reason:"invalidPrivateRecord"}]);
 h.session.destroy();
});
