import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticArgumentRegister as create} from "../js/workspace/application/argument-register.js";
import {createSyntheticConceptProblemRegister} from "../js/workspace/application/concept-problem-register.js";
import {createSyntheticResearchProtocol} from "../js/workspace/domain/research-protocol.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"},project={uid,id:"p",synthetic:true,researchQuestion:null};
const work={id:"w",title:"Obra ficticia"},ref={kind:"workProject",...scope,id:"w"};
const node=(kind,id)=>({kind,...scope,id});
const snapshot=(works=[work],owner=uid)=>createNotebookProjection({uid:owner,scope,snapshot:{uid:owner,synthetic:true,projectId:"p",library:[work],works,notes:[]}});
function fixture(){
 let p=snapshot();const readProjection=()=>p,protocol=createSyntheticResearchProtocol({uid,scope,project});
 const concepts=createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection});
 concepts.create("problem","p",{formulation:"Problema",context:null,status:"active",parentProblemId:null,questionLink:false});
 const register=create({uid,scope,readProjection,concepts});return {register,concepts,replace:v=>p=v};
}
const pos=(extra={})=>({statement:"Posición provisional",attribution:null,problemRef:null,evidenceRefs:[],links:[],...extra});
const arg=(extra={})=>({...pos(),kind:"argument",premises:[],conclusion:null,...extra});
const link=(predicate,to,id="l",evidenceRefs=[])=>({id,predicate,to,evidenceRefs});
const edit=(r,kind,id,data)=>r.revise(kind,id,{expectedRevision:r.get(kind,id).revision,data});
test("standalone position and non-linear argument do not require a conclusion or problem",()=>{
 const {register:r}=fixture();r.create("position","s",pos());const a=r.create("argument","a",arg({premises:[{id:"p2",text:"Segunda"},{id:"p1",text:"Primera"}]}));
 assert.equal(a.data.conclusion,null);assert.equal(a.data.problemRef,null);assert.deepEqual(a.data.premises.map(p=>p.id),["p2","p1"]);assert.equal(r.relations().length,0);
});
test("objection and response declare precise targets independently of a triplet",()=>{
 const {register:r}=fixture();r.create("position","s",pos());
 assert.throws(()=>r.create("argument","o",arg({kind:"objection"})),{code:"INVALID"});
 r.create("argument","o",arg({kind:"objection",links:[link("objects_to",node("position","s"))]}));
 r.create("argument","q",arg({kind:"response",links:[link("responds_to",node("argument","o"))]}));
 assert.deepEqual(r.relations().map(l=>[l.from.id,l.predicate,l.to.id,l.origin,l.status]),[["o","objects_to","s","manual","accepted"],["q","responds_to","o","manual","accepted"]]);
});
test("typed links preserve direction and reject missing, foreign, self and duplicate targets",()=>{
 const {register:r}=fixture();r.create("position","s",pos({problemRef:node("problem","p")}));
 for(const l of [link("supports",node("position","missing")),link("supports",{...node("position","s"),projectId:"q"}),link("supports",node("argument","a")),link("influences",node("position","s"))])
  assert.throws(()=>r.create("argument","a",arg({links:[l]})));
 assert.throws(()=>r.create("argument","a",arg({links:[link("supports",node("position","s")),link("supports",node("position","s"),"other")]})),{code:"INVALID"});
 r.create("argument","a",arg({links:[link("qualifies",node("position","s"))]}));
 edit(r,"position","s",pos({links:[link("responds_to",node("argument","a"))]}));assert.equal(r.relations().length,2);
});
test("attributed statements require evidence and own reflection remains distinct",()=>{
 const {register:r}=fixture();assert.throws(()=>r.create("position","s",pos({attribution:"Autor QA"})),{code:"INVALID"});
 r.create("position","s",pos({attribution:"Autor QA",evidenceRefs:[ref]}));
 assert.equal(r.describe("position","s").origin,"attributed");assert.equal(r.describe("position","s").evidence[0].title,"Obra ficticia");
 r.create("argument","a",arg());assert.equal(r.describe("argument","a").origin,"investigator");
});
test("unavailable evidence remains visible; new attribution to missing source fails",()=>{
 const {register:r,replace}=fixture();const prior=r.create("position","s",pos({attribution:"Autor QA",evidenceRefs:[ref]}));replace(snapshot([]));
 assert.equal(r.describe("position","s").evidence[0].status,"unavailable");
 assert.equal(edit(r,"position","s",prior.data),prior);
 assert.throws(()=>edit(r,"position","s",{...prior.data,statement:"Nueva afirmación"}),{code:"NOT_FOUND"});
 assert.throws(()=>r.create("argument","a",arg({evidenceRefs:[ref]})),{code:"NOT_FOUND"});
});
test("CAS and historical revisions retain prior relation and premise order",()=>{
 const {register:r}=fixture();r.create("position","s",pos());const a=r.create("argument","a",arg({links:[link("supports",node("position","s"))]}));
 const changed=edit(r,"argument","a",{...a.data,links:[],conclusion:"Conclusión provisional"});assert.equal(changed.revision,2);
 assert.equal(r.relations().length,0);assert.equal(r.history("argument","a")[0],a);assert.ok(Object.isFrozen(a.data.links[0]));
 assert.throws(()=>r.revise("argument","a",{expectedRevision:1,data:changed.data}),{code:"CONFLICT"});
});
test("same IDs are typed; exact scope fences and closure prevent access",()=>{
 const {register:r,replace,concepts}=fixture();r.create("position","same",pos());r.create("argument","same",arg());
 assert.equal(r.list("position").length,1);assert.equal(r.list("argument").length,1);
 replace(snapshot([work],"bob"));assert.throws(()=>r.relations(),{code:"READ_ONLY"});replace(snapshot());concepts.close();
 assert.throws(()=>r.list("argument"),{code:"SESSION_ENDED"});r.close();assert.throws(()=>r.get("position","same"),{code:"SESSION_ENDED"});
});
test("record, premise and revision budgets fail without partial writes",()=>{
 const {register:r}=fixture();r.create("argument","a",arg());
 assert.throws(()=>edit(r,"argument","a",arg({statement:"漢".repeat(3000)})),{code:"LIMIT"});
 assert.throws(()=>edit(r,"argument","a",arg({premises:[{id:"p",text:"A"},{id:"p",text:"B"}]})),{code:"INVALID"});
 for(let i=2;i<=30;i++)edit(r,"argument","a",arg({statement:String(i)}));
 assert.throws(()=>edit(r,"argument","a",arg({statement:"Límite"})),{code:"LIMIT"});assert.equal(r.history("argument","a").length,30);
});
