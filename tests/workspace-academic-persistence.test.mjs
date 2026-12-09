import test from "node:test";
import assert from "node:assert/strict";
import {readPersistedAcademic,planPersistedAcademicRevision,academicRecordPath} from "../js/workspace/application/academic-persistence.js";
import {isAccountPurgeDescendantPath} from "../js/workspace/application/workspace-account-purge-plan.js";
const actor={uid:"alice",emailVerified:true},scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},t={seconds:1,nanoseconds:0};
const ref={kind:"workProject",...scope,id:"w"},node=(kind,id)=>({kind,...scope,id});
const concept={label:"Justicia",language:"es",definitions:[{id:"d",kind:"authorDefinition",text:"Literal",attribution:"Autora",sourceRef:ref,locator:null}],tags:[]};
const problem={formulation:"Problema",context:null,status:"active",parentProblemId:null,questionLink:false};
const position={statement:"Posición",attribution:null,problemRef:node("problem","p"),evidenceRefs:[ref],links:[]};
const argument={...position,kind:"objection",premises:[{id:"p1",text:"Premisa"}],conclusion:null,links:[{id:"l",predicate:"objects_to",to:node("position","s"),evidenceRefs:[]}]};
const setup=()=>({account:{},accountFence:null,scopeFence:null,root:{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta"},complete:true,records:[],notebook:{library:[],works:[{id:"w",title:"Obra"}],notes:[]}});
const read=o=>readPersistedAcademic({actor,request,observation:o});
const edit=(o,kind,id,data,expectedRevision=0,operationId=kind+"-"+id+"-"+expectedRevision)=>planPersistedAcademicRevision({actor,request:{...request,kind,id,data,expectedRevision,operationId},observation:o});
function apply(o,p){for(const w of p.writes){const collection=w.path.at(-2),id=w.path.at(-1),data={...w.fields,...Object.fromEntries(w.serverTimestampFields.map(k=>[k,t]))},i=o.records.findIndex(x=>x.collection===collection&&x.id===id);assert.equal(i===-1,w.method==="create");if(i<0)o.records.push({collection,id,data});else o.records[i]={collection,id,data};}}
function populated(){const o=setup();for(const [k,id,d] of [["problem","p",problem],["concept","c",concept],["position","s",position],["argument","a",argument]])apply(o,edit(o,k,id,d));return o;}
test("typed academic histories rehydrate with explicit directed relations and no copied source metadata",()=>{
 const o=populated(),r=read(o);assert.equal(r.histories.length,4);assert.equal(r.relations[0].predicate,"objects_to");assert.equal(r.relations[0].to.id,"s");assert.ok(!JSON.stringify(o.records).includes('"title":"Obra"'));
 apply(o,edit(o,"concept","c",{...concept,label:"Revisión"},1));assert.equal(read(o).histories.find(h=>h.kind==="concept").revisions.length,2);
});
test("missing historical source is retained but new attribution is rejected",()=>{
 const o=populated();o.notebook.works=[];assert.equal(read(o).histories.length,4);
 assert.throws(()=>edit(o,"concept","new",concept),{code:"NOT_FOUND"});
 assert.throws(()=>edit(o,"argument","new",{...argument,statement:"Nueva"}),{code:"NOT_FOUND"});
 apply(o,edit(o,"concept","c",{...concept,label:"Revisión"},1));assert.equal(read(o).histories.find(h=>h.kind==="concept").revisions.length,2);
});
test("CAS exact replay and immutable historical record",()=>{
 const o=setup();apply(o,edit(o,"concept","c",concept));apply(o,edit(o,"concept","c",{...concept,label:"Nueva"},1));
 const p=edit(o,"concept","c",concept);assert.equal(p.replayed,true);assert.equal(p.currentRevision,2);assert.equal(p.record.revision,1);assert.deepEqual(p.writes,[]);
 assert.throws(()=>edit(o,"concept","c",{...concept,label:"Otro"},0),{code:"CONFLICT"});
 assert.throws(()=>edit(o,"concept","c",concept,1,"stale"),{code:"CONFLICT"});
});
test("cross-record hierarchy and academic target validation remain in domain model",()=>{
 const o=populated();apply(o,edit(o,"problem","child",{...problem,parentProblemId:"p"}));
 assert.throws(()=>edit(o,"problem","p",{...problem,parentProblemId:"child"},1),{code:"INVALID"});
 assert.throws(()=>edit(o,"argument","bad",{...argument,links:[{...argument.links[0],to:node("position","missing")}]}),{code:"NOT_FOUND"});
});
test("missing history or wrong physical path fails closed",()=>{
 for(const change of [o=>o.records.pop(),o=>o.records[0].id="wrong",o=>o.records[0].data.activationId="other",o=>o.records.push({...o.records[0]})]){
  const o=populated();change(o);assert.throws(()=>read(o),{code:"INVALID"});
 }
});
test("fences and archived project prevent writes; academic paths project-only and purgeable",()=>{
 for(const key of ["accountFence","scopeFence"]){const o=setup();o[key]={};assert.throws(()=>read(o),{code:"NOT_FOUND"});}
 const o=populated();o.root.status="archived";assert.equal(read(o).writable,false);assert.throws(()=>edit(o,"concept","new",concept),{code:"READ_ONLY"});
 for(const kind of ["concept","problem","position","argument"]){const p=academicRecordPath("alice",scope,kind,"id",1);assert.equal(isAccountPurgeDescendantPath(p,"alice"),true);assert.equal(isAccountPurgeDescendantPath(p,"bob"),false);}
 assert.throws(()=>academicRecordPath("alice",{scopeKind:"personal"},"concept","c",1),{code:"INVALID"});
});
