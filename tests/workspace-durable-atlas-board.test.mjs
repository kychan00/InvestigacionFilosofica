import test from "node:test";
import assert from "node:assert/strict";
import {readPersistedAtlasBoard,planPersistedAcademicRevision} from "../js/workspace/application/academic-persistence.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {normalizeRelation,relationId} from "../js/research-notes-atlas-model.js";
import {atlasNodeKey} from "../js/workspace/application/atlas-board-projection.js";
const uid="alice",actor={uid,emailVerified:true},scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},t={seconds:1,nanoseconds:0};
const ref=(kind,id)=>({kind,...scope,id}),work={id:"w",title:"Obra QA"};
const note=(id,includeInAtlas=true)=>({id,...newResearchNote(work,{type:"idea",title:"Nota "+id,body:"dialéctica autonomía estética",includeInAtlas})});
const link=normalizeRelation({fromId:"a",toId:"b",type:"comparison",description:"Declarada"});
function fixture(){
 const a=note("a"),b=note("b"),hidden=note("hidden",false);a.linkIds=[link.id];b.linkIds=[link.id];
 return {observation:{account:{},accountFence:null,scopeFence:null,root:{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta"},complete:true,records:[],notebook:{library:[work],works:[work],notes:[a,b,hidden]}},graph:{complete:true,noteLinks:[{id:link.id,data:link}],noteBoards:[{id:"a",data:{x:800,y:400}}]}};
}
const read=f=>readPersistedAtlasBoard({actor,request,...f});
function add(f,kind,id,data){
 const plan=planPersistedAcademicRevision({actor,request:{...request,kind,id,data,operationId:"create-"+kind+"-"+id,expectedRevision:0},observation:f.observation});
 for(const w of plan.writes)f.observation.records.push({collection:w.path.at(-2),id:w.path.at(-1),data:structuredClone({...w.fields,...Object.fromEntries(w.serverTimestampFields.map(k=>[k,t]))})});
}
test("canonical graph read preserves note coordinates, visibility and undirected legacy edges",()=>{
 const v=read(fixture());assert.equal(v.readOnly,true);assert.equal(Object.hasOwn(v,"revision"),false);
 assert.equal(v.atlas.nodes.some(n=>n.ref.id==="hidden"),false);assert.equal(v.board.nodes.some(n=>n.ref.id==="hidden"),true);
 assert.deepEqual(v.board.positions.find(n=>n.key===atlasNodeKey(ref("note","a"))).position,{x:800,y:400});
 const edge=v.atlas.edges.find(e=>e.id===link.id);assert.equal(edge.direction,"undirected");assert.equal(edge.origin,"manual");assert.equal(edge.legacyType,"comparison");
});
test("academic graph is derived from persisted histories and uses typed identities",()=>{
 const f=fixture();add(f,"concept","a",{label:"Concepto",language:null,definitions:[],tags:[]});
 add(f,"position","a",{statement:"Posición",attribution:null,problemRef:null,evidenceRefs:[],links:[{id:"l",predicate:"supports",to:ref("concept","a"),evidenceRefs:[ref("workProject","w")]}]});
 const v=read(f),e=v.atlas.edges.find(x=>x.vocabulary==="academic");assert.equal(e.direction,"directed");assert.equal(e.predicate,"supports");assert.equal(e.evidence[0].status,"available");
 assert.equal(new Set(v.atlas.nodes.filter(n=>n.ref.id==="a").map(n=>atlasNodeKey(n.ref))).size,3);
 assert.equal(f.graph.noteLinks.length,1);
});
test("incomplete, orphan, duplicate or divergent legacy graph fails closed",()=>{
 for(const change of [f=>f.graph.complete=false,f=>f.graph.noteLinks=[],f=>f.graph.noteLinks.push(f.graph.noteLinks[0]),f=>f.graph.noteBoards.push({id:"missing",data:{x:1,y:2}}),f=>f.graph.noteBoards[0].data.x=-1,f=>f.observation.notebook.notes[0].linkIds=[]]){
  const f=fixture();change(f);assert.throws(()=>read(f),e=>["INVALID","LIMIT"].includes(e.code));
 }
});
test("fences deny graph reads and archive remains explicitly read only",()=>{
 for(const key of ["accountFence","scopeFence"]){const f=fixture();f.observation[key]={};assert.throws(()=>read(f),{code:"NOT_FOUND"});}
 const f=fixture();f.observation.root.status="archived";assert.equal(read(f).projectWritable,false);
});
