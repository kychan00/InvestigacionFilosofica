import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticResearchProtocol as create,PROTOCOL_TEMPLATES,PROTOCOL_FIELDS} from "../js/workspace/domain/research-protocol.js";
const scope={scopeKind:"project",projectId:"p"},project={uid:"alice",id:"p",synthetic:true,researchQuestion:"¿Qué es la justicia?"};
const open=templateId=>create({uid:"alice",scope,project,templateId});
const update=(p,fields,templateId=p.get().state.templateId,expectedRevision=p.get().revision)=>p.revise({expectedRevision,state:{templateId,fields}});
test("all nine optional methodological prompts exist and create blank protocols",()=>{
 assert.equal(PROTOCOL_TEMPLATES.length,9);
 for(const {id} of PROTOCOL_TEMPLATES){const p=open(id);assert.equal(p.get().state.templateId,id);assert.ok(Object.values(p.get().state.fields).every(v=>v===null));}
 assert.deepEqual(PROTOCOL_FIELDS.map(x=>x.id),["object","problematic","problem","justification","objectives","method","delimitation","hypothesis","thesis"]);
});
test("canonical project question is read live and never duplicated in state/history",()=>{
 const p=open("free");assert.equal(p.question(project),project.researchQuestion);
 assert.equal(p.question({...project,researchQuestion:"Nueva pregunta"}),"Nueva pregunta");
 update(p,{problem:"Formulación provisional"});
 assert.ok(!JSON.stringify(p.history()).includes(project.researchQuestion));
 assert.throws(()=>update(p,{researchQuestion:"Duplicada"}),{code:"INVALID"});
 assert.throws(()=>p.question({...project,id:"otro"}),{code:"READ_ONLY"});
 assert.throws(()=>p.question({...project,uid:"bob"}),{code:"READ_ONLY"});
});
test("problem can change without a thesis, hypothesis or chosen method",()=>{
 const p=open("free");const first=update(p,{problem:"  Problema inicial  "});const second=update(p,{problem:"Problema revisado"});
 assert.equal(first.state.fields.problem,"  Problema inicial  ");assert.equal(second.state.fields.hypothesis,null);assert.equal(second.state.fields.thesis,null);assert.equal(second.state.fields.method,null);
 assert.equal(p.history()[1],first);assert.equal(p.history()[2],second);
});
test("template selection does not fabricate fields or force method",()=>{
 const p=open("analytic");update(p,{method:"Lectura comparada",object:"Texto"});const prior=p.get();
 const changed=update(p,{...prior.state.fields},"phenomenological");
 assert.equal(changed.state.fields.method,"Lectura comparada");assert.equal(changed.state.fields.object,"Texto");
 assert.equal(changed.state.fields.thesis,null);
});
test("CAS rejects stale no-op and no-op keeps revision and history",()=>{
 const p=open("free");const first=update(p,{problem:"P"});assert.equal(update(p,{problem:"P"}),first);
 assert.throws(()=>update(p,{problem:"P"},"free",0),{code:"CONFLICT"});assert.equal(p.history().length,2);
});
test("invalid field shapes, foreign scope, unknown template and byte limits fail intact",()=>{
 const p=open("free");
 for(const fields of [{problem:42},{unknown:"x"},{question:"x"}])assert.throws(()=>update(p,fields),{code:"INVALID"});
 assert.throws(()=>update(p,{problem:"漢".repeat(3000)}),{code:"LIMIT"});
 assert.throws(()=>update(p,{object:"a".repeat(8192),problem:"a".repeat(8192),method:"a".repeat(8192),objectives:"a".repeat(8192)}),{code:"LIMIT"});
 assert.throws(()=>update(p,{},"future"),{code:"INVALID"});
 assert.throws(()=>create({uid:"alice",scope,project:{...project,synthetic:false}}),{code:"READ_ONLY"});
 assert.throws(()=>create({uid:"alice",scope:{scopeKind:"personal"},project}),{code:"READ_ONLY"});
 assert.equal(p.history().length,1);
});
test("bounded history fails without eviction and close retires local access",()=>{
 const p=open("free");for(let i=1;i<50;i++)update(p,{problem:String(i)});
 assert.throws(()=>update(p,{problem:"overflow"}),{code:"LIMIT"});
 assert.equal(p.history().length,50);assert.equal(p.get().state.fields.problem,"49");
 p.close();assert.throws(()=>p.get(),{code:"SESSION_ENDED"});assert.throws(()=>p.question(project),{code:"SESSION_ENDED"});
});
