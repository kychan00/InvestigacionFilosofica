import test from "node:test";
import assert from "node:assert/strict";
import {createSyntheticAtlasBoard as create,atlasNodeKey} from "../js/workspace/application/atlas-board-projection.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {createSyntheticResearchProtocol} from "../js/workspace/domain/research-protocol.js";
import {createSyntheticConceptProblemRegister} from "../js/workspace/application/concept-problem-register.js";
import {createSyntheticArgumentRegister} from "../js/workspace/application/argument-register.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {normalizeRelation,relationId,buildNoteAtlas} from "../js/research-notes-atlas-model.js";
import {layoutBoard} from "../js/research-notes-board-model.js";
const uid="alice",scope={scopeKind:"project",projectId:"p"},project={uid,id:"p",synthetic:true,researchQuestion:"Pregunta QA"};
const ref=(kind,id)=>({kind,...scope,id});
const work={id:"same",title:"Obra QA"};
const note=(id,body,includeInAtlas=true)=>({id,...newResearchNote(work,{type:"idea",title:"Nota QA",body,includeInAtlas})});
const position=(extra={})=>({statement:"Posición QA",attribution:null,problemRef:null,evidenceRefs:[],links:[],...extra});
const link=(to,predicate="supports",evidenceRefs=[])=>({id:"local",to,predicate,evidenceRefs});
function fixture({noteLinks=[],notes=[note("same","dialéctica autonomía estética"),note("b","dialéctica autonomía estética"),note("c","archivo jurídico derecho"),note("hidden","dialéctica autonomía estética",false)],noteBoards=new Map([["same",{x:800,y:400}]])}={}){
 const snapshot={uid,projectId:"p",synthetic:true,library:[work],works:[work],notes,noteLinks,noteBoards};
 let projection=createNotebookProjection({uid,scope,snapshot});const readProjection=()=>projection;
 const protocol=createSyntheticResearchProtocol({uid,scope,project});
 const concepts=createSyntheticConceptProblemRegister({uid,scope,protocol,readProjection});
 const args=createSyntheticArgumentRegister({uid,scope,concepts,readProjection});
 const graph=create({uid,scope,snapshot,readProjection,concepts,arguments:args});
 return {graph,concepts,args,snapshot,readProjection,replace:p=>projection=p,view:()=>graph.view(project)};
}
test("legacy model controls eligibility, suggestions and world positions; input stays intact",()=>{
 const f=fixture(),v=f.view(),legacy=buildNoteAtlas(f.snapshot.notes,[]);
 assert.deepEqual(v.atlas.legacy.suggested,legacy.suggested);
 assert.ok(!v.atlas.nodes.some(n=>n.ref.id==="hidden"));
 assert.ok(v.board.nodes.some(n=>n.ref.id==="hidden"));
 for(const [id,p] of layoutBoard(f.snapshot.notes,f.snapshot.noteBoards))assert.deepEqual(v.board.positions.find(n=>n.key===atlasNodeKey(ref("note",id))).position,p);
 assert.deepEqual(f.snapshot.noteBoards.get("same"),{x:800,y:400});
});
test("accept affinity explicitly; distinguish origin from manual connection",()=>{
 const f=fixture(),id=relationId("same","b");
 const proposed=f.view().atlas.edges.find(l=>l.id===id&&l.status==="suggested");assert.ok(proposed);
 f.graph.acceptSuggestion({expectedRevision:0,id});
 f.graph.connectNotes({expectedRevision:1,fromId:"same",toId:"c",type:"comparison"});
 const v=f.view(),a=v.atlas.edges.find(l=>l.id===id);
 assert.deepEqual([a.origin,a.status,a.legacyType],["suggested","accepted","affinity"]);assert.equal(a.key,proposed.key);assert.deepEqual(a.suggestion,{score:proposed.score,terms:proposed.terms});
 assert.equal(v.atlas.edges.find(l=>l.id===relationId("same","c")).origin,"manual");
 assert.equal(v.board.edges.length,2);assert.equal(f.snapshot.noteLinks.length,0);
});
test("legacy relations are not reinterpreted as academic predicates or historical evidence",()=>{
 const l=normalizeRelation({fromId:"same",toId:"b",type:"influence",description:"Declaración QA"});
 const f=fixture({noteLinks:[l]}),edge=f.view().atlas.edges.find(e=>e.id===l.id);
 assert.equal(edge.legacyType,"influence");assert.equal(edge.predicate,undefined);assert.equal(edge.direction,"undirected");
 assert.deepEqual(edge.evidenceRefs,[]);assert.equal(edge.origin,"manual");
});
test("typed nodes and local relation IDs cannot collide; directed predicates remain canonical",()=>{
 const f=fixture();f.concepts.create("concept","same",{label:"Concepto QA",language:null,tags:[],definitions:[]});
 f.args.create("position","same",position({links:[link(ref("concept","same"),"qualifies",[ref("workProject","same")])]}));
 f.args.create("position","other",position({links:[link(ref("position","same"),"supports",[{kind:"workLibrary",scopeKind:"library",id:"same"}])]}));
 const v=f.view(),edges=v.atlas.edges.filter(l=>l.vocabulary==="academic");
 assert.equal(new Set(edges.map(l=>l.key)).size,2);assert.deepEqual(edges.map(l=>l.predicate),["qualifies","supports"]);
 assert.ok(edges.every(l=>l.direction==="directed"&&l.evidence[0].status==="available"));
 assert.equal(new Set(v.atlas.nodes.filter(n=>n.ref.id==="same").map(n=>atlasNodeKey(n.ref))).size,5);
 assert.equal(f.args.relations().length,2);
});
test("live academic revisions and canonical question are read, not copied into graph state",()=>{
 const f=fixture();f.concepts.create("problem","q",{formulation:null,context:null,status:"active",parentProblemId:null,questionLink:true});
 f.args.create("position","s",position({links:[link(ref("problem","q"))]}));
 assert.equal(f.view().atlas.nodes.find(n=>n.ref.id==="q").title,"Pregunta QA");
 assert.equal(f.graph.view({...project,researchQuestion:"Otra pregunta"}).atlas.nodes.find(n=>n.ref.id==="q").title,"Otra pregunta");
 f.args.revise("position","s",{expectedRevision:1,data:position()});
 assert.equal(f.view().atlas.edges.filter(l=>l.vocabulary==="academic").length,0);
});
test("stale revision, hidden notes, duplicates and missing suggestions fail without a write",()=>{
 const f=fixture();f.graph.acceptSuggestion({expectedRevision:0,id:relationId("same","b")});
 assert.throws(()=>f.graph.connectNotes({expectedRevision:0,fromId:"same",toId:"c",type:"comparison"}),{code:"CONFLICT"});
 assert.throws(()=>f.graph.connectNotes({expectedRevision:1,fromId:"same",toId:"b",type:"influence"}),{code:"CONFLICT"});
 assert.throws(()=>f.graph.connectNotes({expectedRevision:1,fromId:"same",toId:"hidden",type:"affinity"}),{code:"INVALID"});
 assert.throws(()=>f.graph.acceptSuggestion({expectedRevision:1,id:"missing"}),{code:"NOT_FOUND"});
 assert.equal(f.view().revision,1);
});
test("move uses canonical legacy coordinates and does not mutate input or graph edges",()=>{
 const f=fixture(),before=f.view();f.graph.moveNote({expectedRevision:0,id:"same",position:{x:-10,y:501.4}});
 const after=f.view();assert.deepEqual(after.board.positions.find(p=>p.key===atlasNodeKey(ref("note","same"))).position,{x:0,y:501});
 assert.deepEqual(before.atlas.edges,after.atlas.edges);assert.deepEqual(f.snapshot.noteBoards.get("same"),{x:800,y:400});
 assert.ok(Object.isFrozen(after.board.positions[0].position));
});
test("scope change, projection replacement and closure fail closed",()=>{
 const f=fixture();const other={...f.snapshot,uid:"bob"};
 f.replace(createNotebookProjection({uid:"bob",scope,snapshot:other}));assert.throws(f.view,{code:"READ_ONLY"});
 f.replace(createNotebookProjection({uid,scope,snapshot:f.snapshot}));assert.throws(f.view,{code:"CONFLICT"});
 f.graph.close();assert.throws(f.view,{code:"SESSION_ENDED"});
});
