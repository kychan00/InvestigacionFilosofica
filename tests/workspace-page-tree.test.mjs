import test from "node:test";
import assert from "node:assert/strict";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
const make=(tree,id,parentPageId=null,title=id)=>tree.create({id,title,parentPageId});
test("create nested pages and deterministic ancestry",()=>{
 const t=createPageTree();make(t,"a");make(t,"b","a");make(t,"c","b");
 assert.deepEqual(t.pathTo("c").map(p=>p.id),["a","b","c"]);assert.deepEqual(t.children("a").map(p=>p.id),["b"]);
 assert.equal(t.structureRevision,4);assert.ok(Object.isFrozen(t.get("a")));
});
test("reject cycles, unknown parents and duplicate IDs atomically",()=>{
 const t=createPageTree();make(t,"a");make(t,"b","a");const old=t.snapshot(),rev=t.structureRevision;
 assert.throws(()=>t.move("a","b"));assert.throws(()=>make(t,"c","missing"));assert.throws(()=>make(t,"a"));
 assert.deepEqual(t.snapshot(),old);assert.equal(t.structureRevision,rev);
});
test("depth limit applies to whole subtree on move",()=>{
 const t=createPageTree();for(let i=0;i<8;i++)make(t,"p"+i,i?"p"+(i-1):null);
 make(t,"a");make(t,"b","a");const before=t.snapshot();
 assert.throws(()=>t.move("a","p6"));assert.throws(()=>make(t,"p8","p7"));assert.deepEqual(t.snapshot(),before);
});
test("trash hides subtree without discarding independently trashed descendants",()=>{
 const t=createPageTree();make(t,"a");make(t,"b","a");make(t,"c","b");
 t.trash("c");t.trash("a");
 assert.equal(t.visible("b"),false);assert.deepEqual(t.trashRoots().map(p=>p.id),["a"]);
 assert.throws(()=>t.restore("c"));assert.throws(()=>make(t,"d","b"));
 t.restore("a");assert.equal(t.visible("b"),true);assert.equal(t.visible("c"),false);
 t.restore("c");assert.equal(t.visible("c"),true);
});
test("move and reorder preserve IDs and update paths",()=>{
 const t=createPageTree();make(t,"a");make(t,"b");make(t,"c");
 t.move("c",null,"a");assert.deepEqual(t.children().map(p=>p.id),["c","a","b"]);
 t.move("a","b");assert.deepEqual(t.pathTo("a").map(p=>p.id),["b","a"]);
});
test("dense ranks normalize within sibling group",()=>{
 const t=createPageTree([{id:"a",title:"a",parentPageId:null,rank:1,revision:1,status:"active"},{id:"b",title:"b",parentPageId:null,rank:2,revision:1,status:"active"}]);
 t.create({id:"c",title:"c",beforeId:"b"});
 assert.deepEqual(t.children().map(p=>p.id),["a","c","b"]);
 assert.equal(t.get("a").rank,1024);
});
test("rename and metadata-only duplication do not copy descendants",()=>{
 const t=createPageTree();make(t,"a");make(t,"b","a");const rev=t.get("a").revision;
 t.rename("a"," Título ");assert.equal(t.get("a").title,"Título");assert.equal(t.get("a").revision,rev+1);
 t.duplicate("a","copy");assert.equal(t.get("copy").title,"Título (copia)");assert.deepEqual(t.children("copy"),[]);
});
test("separate scope models cannot move to other scope IDs",()=>{
 const a=createPageTree(),b=createPageTree();make(a,"a");make(b,"b");
 assert.throws(()=>a.move("a","b"));assert.equal(b.get("a"),null);
});
test("invalid imported hierarchy, IDs and titles are rejected",()=>{
 assert.throws(()=>createPageTree([{id:"a",title:"a",parentPageId:"a",rank:1,revision:1,status:"active"}]));
 const t=createPageTree();assert.throws(()=>make(t,"bad/id"));assert.throws(()=>make(t,"a",null," "));assert.throws(()=>make(t,"b",null,"x".repeat(241)));
});
