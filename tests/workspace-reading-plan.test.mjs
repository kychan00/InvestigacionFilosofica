import test from "node:test";
import assert from "node:assert/strict";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {createSyntheticReadingPlan,validateReadingState,readingProgress} from "../js/workspace/application/reading-plan.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"};
const work={id:"same",title:"Fenomenología ficticia",authors:[{name:"Autor QA"}],year:1900,type:"book"};
const otherEdition={...work,id:"edition-two",title:work.title,year:2000};
const state=(patch={})=>({role:null,status:null,currentPage:null,totalPages:null,...patch});
const ref=(id="same",projectId="p")=>({kind:"workProject",scopeKind:"project",projectId,id});
function setup({owner=uid,project=scope,works=[work,otherEdition],library=[work]}={}){
 const projection=createNotebookProjection({uid:owner,scope:project,snapshot:{uid:owner,projectId:project.projectId,synthetic:true,works,library,notes:[]}});
 const plan=createSyntheticReadingPlan({uid:owner,scope:project,projection});
 return {projection,plan};
}
test("reading list includes existing project assignments only and keeps same-title editions distinct",()=>{
 const {plan}=setup();
 assert.deepEqual(plan.list().map(r=>r.ref.id),["same","edition-two"]);
 assert.equal(plan.get(ref()).revision,0);assert.deepEqual(plan.get(ref()).state,state());
 assert.throws(()=>plan.get({kind:"workLibrary",scopeKind:"library",id:"same"}),{code:"READ_ONLY"});
});
test("classification is project-local and not a mutation of work or bibliography",()=>{
 const a=setup(),b=setup({project:{scopeKind:"project",projectId:"q"}});
 a.plan.update(ref(),{expectedRevision:0,state:state({role:"primary"})});
 b.plan.update(ref("same","q"),{expectedRevision:0,state:state({role:"secondary"})});
 assert.equal(a.plan.get(ref()).state.role,"primary");
 assert.equal(b.plan.get(ref("same","q")).state.role,"secondary");
 assert.equal(Object.hasOwn(a.projection.resolve(ref()),"role"),false);
 assert.equal(a.plan.get(ref("edition-two")).state.role,null);
});
test("account and scope must match an explicitly synthetic project projection",()=>{
 const {projection}=setup();
 assert.throws(()=>createSyntheticReadingPlan({uid:"bob",scope,projection}),{code:"READ_ONLY"});
 assert.throws(()=>createSyntheticReadingPlan({uid,scope:{scopeKind:"personal"},projection}),{code:"READ_ONLY"});
 assert.throws(()=>createSyntheticReadingPlan({uid,scope,projection:{...projection,identity:{uid,scope,synthetic:false}}}),{code:"READ_ONLY"});
 const b=setup({owner:"bob"});assert.equal(b.plan.get(ref()).state.role,null);
});
test("reading status never infers progress and unknown length stays unknown",()=>{
 assert.equal(readingProgress(state({status:"studied"})).percent,null);
 assert.equal(readingProgress(state({currentPage:30})).percent,null);
 assert.equal(readingProgress(state({totalPages:200})).percent,null);
 assert.equal(readingProgress(state({currentPage:30,totalPages:200})).percent,15);
 const {plan}=setup();const row=plan.update(ref(),{expectedRevision:0,state:state({status:"reading",currentPage:200,totalPages:200})});
 assert.equal(row.state.status,"reading");assert.equal(row.progress.percent,100);
});
test("invalid or future reading metadata is rejected without replacing prior state",()=>{
 const {plan}=setup();plan.update(ref(),{expectedRevision:0,state:state({status:"reading"})});
 for(const bad of [state({currentPage:0}),state({currentPage:51,totalPages:50}),state({totalPages:1.5}),state({role:"unknown"}),state({status:"finished"}),{...state(),edition:"invented"}]){
  assert.throws(()=>plan.update(ref(),{expectedRevision:1,state:bad}),{code:"INVALID"});
 }
 assert.equal(plan.get(ref()).revision,1);assert.equal(plan.get(ref()).state.status,"reading");
});
test("local revision conflict and no-op preserve state; explicit clearing is a new revision",()=>{
 const {plan}=setup();const s=state({role:"primary",status:"toRead"});
 assert.equal(plan.update(ref(),{expectedRevision:0,state:s}).revision,1);
 assert.equal(plan.update(ref(),{expectedRevision:1,state:s}).revision,1);
 assert.throws(()=>plan.update(ref(),{expectedRevision:0,state:state()}),{code:"CONFLICT"});
 assert.equal(plan.update(ref(),{expectedRevision:1,state:state()}).revision,2);
});
test("missing and cross-project assignment cannot acquire reading metadata",()=>{
 const {plan}=setup();
 assert.throws(()=>plan.update(ref("missing"),{expectedRevision:0,state:state()}),{code:"NOT_FOUND"});
 assert.throws(()=>plan.update(ref("same","q"),{expectedRevision:0,state:state()}),{code:"INVALID"});
 assert.equal(plan.list().length,2);
});
test("returned state is immutable and retired plan no longer publishes metadata",()=>{
 const {plan}=setup();const input=state({status:"toRead"});
 const row=plan.update(ref(),{expectedRevision:0,state:input});input.status="studied";
 assert.equal(row.state.status,"toRead");assert.ok(Object.isFrozen(row.state));assert.ok(Object.isFrozen(plan.list()));
 assert.throws(()=>validateReadingState({role:null}),{code:"INVALID"});
 plan.close();assert.throws(()=>plan.list(),{code:"SESSION_ENDED"});
 assert.throws(()=>plan.update(ref(),{expectedRevision:1,state:state()}),{code:"SESSION_ENDED"});
});

test("unknown or null reading update operations fail without changing revision",()=>{
 const {plan}=setup();
 for(const op of [null,{}, {expectedRevision:0,state:state(),future:"unsupported"}])assert.throws(()=>plan.update(ref(),op),{code:"INVALID"});
 assert.equal(plan.get(ref()).revision,0);
});
