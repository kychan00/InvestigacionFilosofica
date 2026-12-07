import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticConceptProblemRegister as create} from "../js/workspace/application/concept-problem-register.js";
import {createSyntheticResearchProtocol} from "../js/workspace/domain/research-protocol.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
const scope={scopeKind:"project",projectId:"p"},uid="alice",project={uid,id:"p",synthetic:true,researchQuestion:"¿Qué es la justicia?"};
const work={id:"w",title:"Obra ficticia"},ref={kind:"workProject",...scope,id:"w"};
const snap=(works=[work],owner=uid)=>createNotebookProjection({uid:owner,scope,snapshot:{synthetic:true,uid:owner,projectId:"p",library:[work],works,notes:[]}});
function fixture(){let projection=snap();const protocol=createSyntheticResearchProtocol({uid,scope,project});
 const register=create({uid,scope,protocol,readProjection:()=>projection});return {register,protocol,replace:p=>projection=p};}
const author={id:"d",kind:"authorDefinition",text:"Definición atribuida",attribution:"Autora QA",sourceRef:ref,locator:{kind:"page",value:"12"}};
const own={id:"o",kind:"ownReflection",text:"Mi reflexión",attribution:null,sourceRef:null,locator:null};
const concept=(definitions=[author,own])=>({label:"Justicia",language:"es",definitions,tags:["ética"]});
const problem=(extra={})=>({formulation:"Problema autónomo",context:null,status:"active",parentProblemId:null,questionLink:false,...extra});
const edit=(r,kind,id,data)=>r.revise(kind,id,{expectedRevision:r.get(kind,id).revision,data});
test("distinguishes attributed definition and reflection with explicit source/locator",()=>{
 const {register:r}=fixture();const row=r.create("concept","c",concept());const d=r.describe("concept","c").definitions;
 assert.equal(d[0].origin,"attributed");assert.equal(d[0].sourceTitle,"Obra ficticia");assert.equal(d[0].locatorStatus,"declared");
 assert.equal(d[1].origin,"investigator");assert.equal(d[1].sourceStatus,"notApplicable");assert.ok(Object.isFrozen(row.data.definitions[0]));
});
test("missing locator is explicit; reflection cannot impersonate author attribution",()=>{
 const {register:r}=fixture();r.create("concept","c",concept([{...author,locator:null}]));
 assert.equal(r.describe("concept","c").definitions[0].locatorStatus,"unknown");
 assert.throws(()=>r.create("concept","bad",concept([{...own,attribution:"Autor"}])),{code:"INVALID"});
 assert.throws(()=>r.create("concept","bad",concept([{...author,sourceRef:null}])),{code:"INVALID"});
});
test("source removal preserves historical formulation but blocks new attribution to missing ref",()=>{
 const {register:r,replace}=fixture();const original=r.create("concept","c",concept());replace(snap([]));
 assert.equal(r.describe("concept","c").definitions[0].sourceStatus,"unavailable");
 assert.equal(r.get("concept","c"),original);
 edit(r,"concept","c",{...concept(),tags:["filosofía"]});
 assert.throws(()=>edit(r,"concept","c",concept([{...author,text:"Cambio sin fuente"}])),{code:"NOT_FOUND"});
 assert.throws(()=>r.create("concept","new",concept()),{code:"NOT_FOUND"});
});
test("typed exact source identities and owner fence",()=>{
 const {register:r,replace}=fixture();r.create("concept","c",concept([{...author,sourceRef:{kind:"workLibrary",scopeKind:"library",id:"w"}}]));
 assert.equal(r.get("concept","c").data.definitions[0].sourceRef.kind,"workLibrary");
 assert.throws(()=>r.create("concept","foreign",concept([{...author,sourceRef:{...ref,projectId:"q"}}])),{code:"INVALID"});
 replace(snap([work],"bob"));assert.throws(()=>r.list("concept"),{code:"READ_ONLY"});assert.throws(()=>r.describe("concept","c"),{code:"READ_ONLY"});
});
test("canonical question remains a link and reflects current Project observation",()=>{
 const {register:r}=fixture();const p=r.create("problem","p",problem({questionLink:true,formulation:null}));
 assert.equal(r.describe("problem","p",project).formulation,project.researchQuestion);
 assert.equal(r.describe("problem","p",{...project,researchQuestion:"Otra pregunta"}).formulation,"Otra pregunta");
 assert.equal(p.data.formulation,null);assert.throws(()=>r.describe("problem","p",{...project,uid:"bob"}),{code:"READ_ONLY"});
 assert.throws(()=>r.create("problem","shadow",problem({questionLink:true})),{code:"INVALID"});
});
test("independent problems need no parent or thesis; optional parents reject cycles",()=>{
 const {register:r}=fixture();r.create("problem","a",problem());r.create("problem","b",problem({parentProblemId:"a"}));
 assert.equal(r.describe("problem","a").formulation,"Problema autónomo");
 assert.throws(()=>edit(r,"problem","a",problem({parentProblemId:"b"})),{code:"INVALID"});
 assert.throws(()=>r.create("problem","c",problem({parentProblemId:"missing"})),{code:"NOT_FOUND"});
 assert.equal(r.get("problem","a").revision,1);
});
test("CAS, no-op, immutable history and distinct typed identities",()=>{
 const {register:r}=fixture();const p=r.create("problem","same",problem());r.create("concept","same",concept());
 assert.equal(edit(r,"problem","same",problem()),p);
 const revised=edit(r,"problem","same",problem({formulation:"Nueva formulación"}));
 assert.equal(revised.revision,2);assert.equal(r.history("problem","same")[0],p);
 assert.throws(()=>r.revise("problem","same",{expectedRevision:1,data:revised.data}),{code:"CONFLICT"});
 assert.throws(()=>r.create("problem","same",problem()),{code:"CONFLICT"});
});
test("limits reject intact and closure retires access",()=>{
 const {register:r}=fixture();r.create("problem","p",problem());
 assert.throws(()=>edit(r,"problem","p",problem({formulation:"漢".repeat(3000)})),{code:"LIMIT"});
 assert.throws(()=>r.create("concept","bad",concept([author,author])),{code:"INVALID"});
 for(let i=2;i<=30;i++)edit(r,"problem","p",problem({formulation:String(i)}));
 assert.throws(()=>edit(r,"problem","p",problem({formulation:"overflow"})),{code:"LIMIT"});
 assert.equal(r.history("problem","p").length,30);r.close();assert.throws(()=>r.list("problem"),{code:"SESSION_ENDED"});
});
