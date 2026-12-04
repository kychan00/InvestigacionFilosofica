import test from "node:test";
import assert from "node:assert/strict";
import {createMemoryWorkspaceRepository} from "../js/workspace/application/memory-workspace-repository.js";
const scope={scopeKind:"personal"},actor={uid:"A",emailVerified:true};
const page=id=>({id,title:id,parentPageId:null,rank:1024,status:"active",revision:1});
const block=(id,rank=1024,pageId="page")=>({id,pageId,rank,revision:1,status:"active",schemaVersion:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"abcdef"}]}});
function setup(blocks=[block("a"),block("b",2048)]){
 const root=uid=>({uid,scope,status:"active",workspaceVersion:1,pages:[page("page"),page("other")],blocks});
 const r=createMemoryWorkspaceRepository({synthetic:true,roots:[root("A"),root("B")],clock:()=>10});
 return {r,s:r.connect(actor,scope)};
}
const op=(s,intent,operationId="struct-1",pageId="page")=>{const p=s.readPage(pageId);return {operationId,pageId,expectedStructureRevision:p.structureRevision,expectedRevisions:p.blocks.map(b=>({id:b.id,revision:b.revision})),intent};};
const active=s=>s.readPage("page").blocks.filter(b=>b.status==="active");
const error=(fn,code)=>assert.throws(fn,e=>e.code===code);
test("split commits both blocks and prior checkpoint atomically",()=>{const {s}=setup();const a=s.mutateStructure(op(s,{kind:"split",id:"a",newId:"c",offset:3}));assert.equal(a.structureRevision,2);assert.deepEqual(active(s).map(b=>b.id),["a","c","b"]);assert.equal(active(s)[0].payload.content[0].text,"abc");assert.equal(active(s)[1].payload.content[0].text,"def");assert.equal(s.listCheckpoints("page")[0].snapshot.payload.content[0].text,"abcdef");});
test("join archives second block and checkpoints both old records",()=>{const {s}=setup();s.mutateStructure(op(s,{kind:"join",id:"a",followingId:"b"}));assert.equal(active(s).length,1);assert.equal(active(s)[0].payload.content.map(x=>x.text).join(""),"abcdefabcdef");assert.equal(s.listCheckpoints("page").length,2);assert.equal(s.readPage("page").blocks.find(b=>b.id==="b").status,"trashed");});
test("structural CAS rejects competing content edit before mutating",()=>{const {r,s}=setup(),o=op(s,{kind:"archive",id:"a"});r.connect(actor,scope).saveBlock({operationId:"text-1",blockId:"b",expectedRevision:1,payload:{content:[{text:"new"}]}});error(()=>s.mutateStructure(o),"CONFLICT");assert.equal(active(s).length,2);assert.equal(s.listCheckpoints("page").length,0);});
test("structural CAS rejects competing move",()=>{const {s}=setup(),o=op(s,{kind:"archive",id:"a"});s.mutateStructure(op(s,{kind:"move",id:"b",beforeId:"a"},"move-1"));error(()=>s.mutateStructure(o),"CONFLICT");assert.deepEqual(active(s).map(b=>b.id),["b","a"]);});
test("ambiguous acknowledgement replays exact operation and checkpoint once",()=>{const {r,s}=setup(),o=op(s,{kind:"archive",id:"a"});r.control.loseNextAcknowledgement();error(()=>s.mutateStructure(o),"ACK_UNKNOWN");const ack=s.mutateStructure(o);assert.equal(ack.replayed,true);assert.equal(ack.structureRevision,2);assert.equal(s.listCheckpoints("page").length,1);});
test("later block change invalidates structural replay",()=>{const {s}=setup(),o=op(s,{kind:"move",id:"b",beforeId:"a"});s.mutateStructure(o);const b=active(s)[0];s.saveBlock({operationId:"text-1",blockId:b.id,expectedRevision:b.revision,payload:{content:[{text:"new"}]}});error(()=>s.mutateStructure(o),"CONFLICT");});
test("archive and restore keep identity and unit revisions",()=>{const {s}=setup();s.mutateStructure(op(s,{kind:"archive",id:"a"}));s.mutateStructure(op(s,{kind:"restore",id:"a"},"restore-1"));assert.equal(active(s)[0].id,"a");assert.equal(active(s)[0].revision,3);assert.equal(s.listCheckpoints("page").length,2);});
test("large renumber is rejected without partial changes",()=>{const {s}=setup(Array.from({length:30},(_,i)=>block("b"+i,(i+1)*1024)));const before=s.readPage("page");error(()=>s.mutateStructure(op(s,{kind:"insert",newId:"new",type:"paragraph",beforeId:"b0"})),"LIMIT");assert.deepEqual(s.readPage("page"),before);assert.equal(s.listCheckpoints("page").length,0);});
test("new block ID cannot collide with another page",()=>{const {s}=setup([block("a"),block("b",1024,"other")]);error(()=>s.mutateStructure(op(s,{kind:"duplicate",id:"a",newId:"b"})),"CONFLICT");});
test("forged fields and incomplete vectors rejected",()=>{const {s}=setup(),o=op(s,{kind:"archive",id:"a"});error(()=>s.mutateStructure({...o,uid:"B"}),"INVALID");error(()=>s.mutateStructure({...o,expectedRevisions:[]}),"CONFLICT");});
test("checkpoint reads scoped by actor",()=>{const {r,s}=setup();s.mutateStructure(op(s,{kind:"archive",id:"a"}));assert.equal(r.connect({uid:"B",emailVerified:true},scope).listCheckpoints("page").length,0);});
test("invalid structural intent never partially changes page",()=>{const {s}=setup(),before=s.readPage("page");error(()=>s.mutateStructure(op(s,{kind:"split",id:"a",newId:"c",offset:99})),"INVALID");assert.deepEqual(s.readPage("page"),before);});
test("ordinary save cannot change paragraph role",()=>{const {s}=setup();error(()=>s.saveBlock({operationId:"role",blockId:"a",expectedRevision:1,payload:{content:[],semanticRole:"hypothesis"}}),"READ_ONLY");});
test("structural replay rejects reused ID with different intent",()=>{const {s}=setup(),o=op(s,{kind:"archive",id:"a"});s.mutateStructure(o);error(()=>s.mutateStructure({...o,intent:{kind:"archive",id:"b"}}),"CONFLICT");assert.equal(active(s)[0].id,"b");});
test("rank-only move does not create content checkpoints",()=>{const {s}=setup();s.mutateStructure(op(s,{kind:"move",id:"b",beforeId:"a"}));assert.equal(s.listCheckpoints("page").length,0);});
