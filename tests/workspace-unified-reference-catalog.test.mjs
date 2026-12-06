import test from "node:test";
import assert from "node:assert/strict";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {newResearchNote} from "../js/research-notes-model.js";
import {createNotebookProjection} from "../js/workspace/application/notebook-projection.js";
import {createUnifiedReferenceCatalog} from "../js/workspace/application/unified-reference-catalog.js";
import {confirmNotebookCitation} from "../js/workspace/application/notebook-citation-capture.js";
const scope={scopeKind:"project",projectId:"p"},uid="alice";
const work={id:"same",title:"Fenomenología del espíritu ficticia",authors:[{name:"Autor inventado"}],year:1900,type:"book"};
const literal="  λόγος — fragmento ficticio.\n  ";
const quote=()=>({id:"same",...newResearchNote(work,{type:"quote",body:literal,locator:{type:"page",value:"12"},edition:{label:"Edición crítica",translator:"Traductora ficticia",year:2020}})});
function setup(){
 const pages=createPageTree();pages.create({id:"current",title:"Actual"});pages.create({id:"same",title:"Capítulo de ontología"});pages.create({id:"child",title:"Subpágina",parentPageId:"same"});
 let snapshot={synthetic:true,uid,projectId:"p",library:[work],works:[work],notes:[quote()]};
 const readProjection=()=>createNotebookProjection({uid:snapshot.uid,scope,snapshot});
 const catalog=createUnifiedReferenceCatalog({uid,scope,pageId:"current",pages,readProjection});
 return {catalog,pages,readProjection,update:patch=>{snapshot={...snapshot,...patch};}};
}
test("unified identities keep page, library, project, note and capture distinct",()=>{
 const {catalog}=setup(),r=catalog.search();
 assert.equal(r.total,6);
 assert.deepEqual(new Set(r.entries.map(e=>e.key)),new Set(["page:same","page:child","workLibrary:same","workProject:same","note:same","capture:same"]));
 assert.ok(Object.isFrozen(r.entries));assert.ok(Object.isFrozen(r.entries[0].ref));
 assert.equal(catalog.select("workLibrary:same").payload.ref.scopeKind,"library");
 assert.equal(catalog.select("workProject:same").payload.ref.projectId,"p");
});
test("contextual search matches accents, author, note body, translator and path",()=>{
 const {catalog}=setup();
 assert.equal(catalog.search({query:"fenomenologia autor inventado",category:"works"}).total,2);
 assert.equal(catalog.search({query:"λογος traductora",category:"citations"}).total,1);
 assert.equal(catalog.search({query:"ontologia",category:"pages"}).total,2);
 assert.equal(catalog.search({query:"nonexistent"}).total,0);
});
test("pagination reports total and deterministic next offset without silent truncation",()=>{
 const {catalog}=setup(),all=catalog.search().entries;
 const first=catalog.search({limit:2}),second=catalog.search({limit:2,offset:first.nextOffset}),last=catalog.search({limit:2,offset:second.nextOffset});
 assert.equal(first.total,6);assert.equal(last.nextOffset,null);
 assert.deepEqual([...first.entries,...second.entries,...last.entries],all);
 assert.throws(()=>catalog.search({limit:101}),{code:"INVALID"});
 assert.throws(()=>catalog.search({query:"x".repeat(241)}),{code:"INVALID"});
});
test("live note link and historical review are separate actions",()=>{
 const {catalog,update,readProjection}=setup();
 const linked=catalog.select("note:same"),capture=catalog.select("capture:same");
 assert.equal(linked.action,"link");assert.equal(linked.type,"noteRef");assert.equal(linked.payload.ref.id,"same");
 assert.equal(capture.action,"reviewCitation");assert.equal(Object.hasOwn(capture,"payload"),false);
 assert.equal(capture.review.capture.literal,literal);
 const changed=quote();changed.body="Otra versión";update({notes:[changed]});
 assert.equal(catalog.select("capture:same").review.capture.literal,"Otra versión");
 assert.throws(()=>confirmNotebookCitation({projection:readProjection(),review:capture.review,confirmed:true}),{code:"CONFLICT"});
});
test("current page and hidden descendants never become selectable",()=>{
 const {catalog,pages}=setup();assert.throws(()=>catalog.select("page:current"),{code:"NOT_FOUND"});
 pages.trash("same");assert.equal(catalog.search({category:"pages"}).total,0);
 assert.throws(()=>catalog.select("page:child"),{code:"NOT_FOUND"});
 pages.trash("current");assert.throws(()=>catalog.search(),{code:"NOT_FOUND"});
});
test("source removal retains historical review with warning, but note removal blocks selection",()=>{
 const {catalog,update}=setup();update({works:[]});
 const capture=catalog.select("capture:same");assert.equal(capture.review.sourceAvailable,false);assert.equal(capture.review.capture.literal,literal);
 assert.throws(()=>catalog.select("workProject:same"),{code:"NOT_FOUND"});
 update({notes:[]});assert.throws(()=>catalog.select("capture:same"),{code:"NOT_FOUND"});
 assert.throws(()=>catalog.select("note:same"),{code:"NOT_FOUND"});
});
test("account change invalidates both search and selection",()=>{
 const {catalog,update}=setup();update({uid:"bob"});
 assert.throws(()=>catalog.search(),{code:"CONFLICT"});assert.throws(()=>catalog.select("capture:same"),{code:"CONFLICT"});
});
test("malformed historical evidence cannot be selected as a capture or downgraded",()=>{
 const {catalog,update}=setup(),bad=quote();bad.edition.extra="unknown";update({notes:[bad]});
 assert.throws(()=>catalog.select("capture:same"),{code:"INVALID"});
 assert.equal(catalog.select("note:same").type,"noteRef");
});
