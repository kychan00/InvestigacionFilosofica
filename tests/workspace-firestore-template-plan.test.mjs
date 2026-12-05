import test from "node:test";
import assert from "node:assert/strict";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {PAGE_TEMPLATES} from "../js/workspace/domain/page-templates.js";
import {encodePageRecord} from "../js/workspace/application/firestore-record-codec.js";
import {estimateTemplateRuleBudget,planFirestoreTemplateCreation} from "../js/workspace/application/firestore-template-plan.js";
const scope={scopeKind:"project",projectId:"p"},actor={uid:"A",emailVerified:true},t={seconds:1,nanoseconds:0};
const page=(id,parentPageId=null,rank=1024,status="active")=>({id,title:id,parentPageId,rank,status,revision:1});
function setup(templateId="protocol",pages=[page("a")]){
 const template=PAGE_TEMPLATES.find(t=>t.id===templateId),ids=template.sections.map((_,i)=>"h"+i);
 const operation={operationId:"create-template",expectedTreeRevision:1,intent:{kind:"create",id:"new",title:"Investigación",parentPageId:null,beforeId:null,templateId,icon:"book",blockIds:ids}};
 const observation={root:{workspaceVersion:1,status:"active",treeRevision:1,title:"Legacy"},pages:createPageTree(pages).snapshot().map(p=>({id:p.id,data:encodePageRecord(p,{schemaVersion:1,structureRevision:1,createdAt:t,updatedAt:t})})),blockExistence:ids.map(id=>({id,exists:false})),complete:true};
 return {scope,actor,operation,observation};
}
const err=(fn,code)=>assert.throws(fn,e=>e.code===code);
test("all academic templates generate exact canonical heading sequence in one plan",()=>{for(const t of PAGE_TEMPLATES.filter(t=>t.id!=="free")){
 const plan=planFirestoreTemplateCreation(setup(t.id));assert.equal(plan.writes.length,t.sections.length+2);
 assert.equal(plan.writes[1].fields.templateId,t.id);assert.deepEqual(plan.writes[1].fields.outline,t.sections);
 assert.deepEqual(plan.writes.slice(2).map(w=>w.fields.payload.content[0].text),t.sections);
 assert.deepEqual(plan.writes.slice(2).map(w=>w.fields.rank),t.sections.map((_,i)=>(i+1)*1024));
 assert.ok(plan.writes.slice(2).every(w=>w.fields.type==="heading"&&w.fields.payload.level===2&&w.fields.lastOperationKind==="template"));
}});
test("plan updates only workspace root fields and creates exact document paths",()=>{const p=planFirestoreTemplateCreation(setup());assert.deepEqual(p.writes[0].path,["users","A","projects","p"]);assert.deepEqual(Object.keys(p.writes[0].fields).sort(),["lastTreeOperationId","lastTreePageId","treeRevision"]);assert.equal(p.writes[1].path.at(-1),"new");assert.equal(p.writes[2].path.at(-1),"h0");assert.ok(p.writes.slice(1).every(w=>w.method==="create"&&!Object.hasOwn(w.fields,"id")));});
test("timestamp sentinel instructions separate from record DTO and no authorization claim",()=>{const p=planFirestoreTemplateCreation(setup());assert.equal(p.authorized,false);assert.equal(p.clientRulesSupported,false);assert.equal(p.requiresSingleTransaction,true);assert.ok(p.writes.every(w=>!Object.hasOwn(w.fields,"updatedAt")));assert.deepEqual(p.writes[1].serverTimestampFields,["createdAt","updatedAt"]);});
test("seven sections exceed illustrative direct-client budget; five within arithmetic only",()=>{const p=estimateTemplateRuleBudget("protocol"),q=estimateTemplateRuleBudget("reading");assert.equal(p.total,25);assert.equal(p.withinDocumentedLimits,false);assert.equal(q.total,19);assert.equal(q.withinDocumentedLimits,true);assert.equal(q.authorized,false);});
test("stale tree CAS and current operation replay refused",()=>{const s=setup();s.observation.root.treeRevision=2;err(()=>planFirestoreTemplateCreation(s),"CONFLICT");s.observation.root.treeRevision=1;s.observation.root.lastTreeOperationId=s.operation.operationId;s.observation.root.lastTreePageId="a";err(()=>planFirestoreTemplateCreation(s),"CONFLICT");});
test("partial page inventory and missing block existence refused",()=>{const s=setup();s.observation.complete=false;err(()=>planFirestoreTemplateCreation(s),"INVALID");s.observation.complete=true;s.observation.blockExistence.pop();err(()=>planFirestoreTemplateCreation(s),"INVALID");});
test("block collision and duplicated existence observation refused",()=>{const s=setup();s.observation.blockExistence[0].exists=true;err(()=>planFirestoreTemplateCreation(s),"CONFLICT");s.observation.blockExistence[0].exists=false;s.observation.blockExistence.push(s.observation.blockExistence[0]);err(()=>planFirestoreTemplateCreation(s),"INVALID");});
test("page ID collision and incomplete or duplicate template block IDs refused",()=>{const s=setup();s.operation.intent.id="a";err(()=>planFirestoreTemplateCreation(s),"CONFLICT");s.operation.intent.id="new";s.operation.intent.blockIds.pop();err(()=>planFirestoreTemplateCreation(s),"INVALID");s.operation.intent.blockIds.push("h0");err(()=>planFirestoreTemplateCreation(s),"INVALID");});
test("archived parent refused; active subpage allowed by trusted planner",()=>{const s=setup("reading",[page("a",null,1024,"trashed")]);s.operation.intent.parentPageId="a";err(()=>planFirestoreTemplateCreation(s),"INVALID");const a=setup("reading");a.operation.intent.parentPageId="a";assert.equal(planFirestoreTemplateCreation(a).writes[1].fields.parentPageId,"a");});
test("dense ranks requiring neighbour rewrites refuse entire plan",()=>{const s=setup("reading",[page("a",null,1)]);s.operation.intent.beforeId="a";err(()=>planFirestoreTemplateCreation(s),"LIMIT");});
test("inactive root and unverified identity refused",()=>{const s=setup();s.observation.root.status="archived";err(()=>planFirestoreTemplateCreation(s),"READ_ONLY");s.actor={uid:"A",emailVerified:false};err(()=>planFirestoreTemplateCreation(s),"UNAUTHENTICATED");});
test("personal scope creates only inside personal root",()=>{const s=setup();s.scope={scopeKind:"personal"};s.observation.root={schemaVersion:1,status:"active",treeRevision:1};const p=planFirestoreTemplateCreation(s);assert.deepEqual(p.writes[0].path,["users","A","workspace","personal"]);assert.ok(p.writes.every(w=>w.path[2]==="workspace"));});
test("plan immutable and input remains unchanged",()=>{const s=setup(),before=JSON.stringify(s);const p=planFirestoreTemplateCreation(s);assert.equal(JSON.stringify(s),before);assert.ok(Object.isFrozen(p.writes));assert.ok(Object.isFrozen(p.writes[2].fields.payload));});
