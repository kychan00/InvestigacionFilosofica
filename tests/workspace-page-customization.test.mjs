import test from "node:test";
import assert from "node:assert/strict";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {PAGE_TEMPLATES,pageTemplate,templateOutline,pageIcon} from "../js/workspace/domain/page-templates.js";
import {createPageRecents} from "../js/workspace/application/page-recents.js";

test("free page defaults to no prescribed sections",()=>{
 const t=createPageTree();const p=t.create({id:"a",title:"Idea"});
 assert.equal(p.templateId,"free");assert.deepEqual(p.outline,[]);assert.equal(p.favorite,false);
});
test("templates supply independent optional outlines",()=>{
 assert.equal(PAGE_TEMPLATES.length,5);
 const a=templateOutline("protocol");a.push("Personal");
 assert.ok(!templateOutline("protocol").includes("Personal"));
 const t=createPageTree();const p=t.create({id:"p",title:"Problema",templateId:"protocol"});
 assert.equal(p.kind,"template");assert.ok(p.outline.includes("Problemática"));assert.ok(Object.isFrozen(p.outline));
});
test("unknown templates and icons reject without mutation",()=>{
 const t=createPageTree();t.create({id:"a",title:"A"});const before=t.snapshot();
 assert.throws(()=>t.create({id:"b",title:"B",templateId:"unknown"}));assert.throws(()=>t.customize("a",{icon:"<script>"}));assert.deepEqual(t.snapshot(),before);
 assert.throws(()=>pageTemplate("bad"));assert.throws(()=>pageIcon("bad"));
});
test("icon and favorite updates do not change structure revision",()=>{
 const t=createPageTree();t.create({id:"a",title:"A"});const rev=t.structureRevision;
 t.customize("a",{icon:"book",favorite:true});assert.equal(t.structureRevision,rev);
 assert.equal(t.get("a").icon,"book");assert.deepEqual(t.favorites().map(p=>p.id),["a"]);
 t.customize("a",{favorite:false});assert.deepEqual(t.favorites(),[]);
});
test("favorites are hidden by ancestor trash and restored with ancestor",()=>{
 const t=createPageTree();t.create({id:"a",title:"A"});t.create({id:"b",title:"B",parentPageId:"a"});t.customize("b",{favorite:true});
 t.trash("a");assert.deepEqual(t.favorites(),[]);t.restore("a");assert.equal(t.favorites()[0].id,"b");
});
test("blank duplication never copies template outline or favorite",()=>{
 const t=createPageTree();t.create({id:"a",title:"A",templateId:"essay",icon:"book"});t.customize("a",{favorite:true});
 const b=t.duplicate("a","b");assert.equal(b.icon,"book");assert.equal(b.favorite,false);assert.deepEqual(b.outline,[]);
});
test("recent pages are deduplicated, bounded, scoped and filtered on trash",()=>{
 const t=createPageTree(),other=createPageTree(),r=createPageRecents(2);
 for(const id of ["a","b","c"])t.create({id,title:id});
 r.visit("a");r.visit("b");r.visit("a");r.visit("c");assert.deepEqual(r.list(t).map(p=>p.id),["c","a"]);
 t.trash("c");assert.deepEqual(r.list(t).map(p=>p.id),["a"]);assert.deepEqual(r.list(other),[]);
});
