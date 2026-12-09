import test from "node:test";
import assert from "node:assert/strict";
import {createLocalNotebookBlockDocument,createBlockDocument} from "../js/workspace/domain/block-document.js";
import {createRichEditorController} from "../js/workspace/application/rich-editor-controller.js";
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

test("unified controller inserts typed live references only in bound local model",()=>{
 const {catalog}=setup(),model=createLocalNotebookBlockDocument({uid,scope,pageId:"current"}),ctl=createRichEditorController({model,unifiedCatalog:catalog,allocateId:()=>"link"});
 const result=ctl.command({kind:"unifiedReference",key:"workProject:same"}).result;
 assert.equal(result.type,"workRef");assert.equal(result.typeVersion,1);assert.equal(result.payload.ref.kind,"workProject");
 for(const other of [createBlockDocument({scope,pageId:"current"}),createLocalNotebookBlockDocument({uid:"bob",scope,pageId:"current"})]){
  const c=createRichEditorController({model:other,unifiedCatalog:catalog,allocateId:()=>"link"});
  assert.throws(()=>c.command({kind:"unifiedReference",key:"note:same"}));assert.equal(other.active().length,0);
 }
});
test("unified command re-reads selected key and refuses historical capture as live link",()=>{
 const {catalog,update}=setup(),model=createLocalNotebookBlockDocument({uid,scope,pageId:"current"}),ctl=createRichEditorController({model,unifiedCatalog:catalog,allocateId:()=>"link"});
 assert.throws(()=>ctl.command({kind:"unifiedReference",key:"capture:same"}));
 update({notes:[]});assert.throws(()=>ctl.command({kind:"unifiedReference",key:"note:same"}),{code:"NOT_FOUND"});
 assert.equal(model.active().length,0);
});

test("unified controller rejects a catalog for another page in the same account and project",()=>{
 const {catalog}=setup(),model=createLocalNotebookBlockDocument({uid,scope,pageId:"same"});
 const ctl=createRichEditorController({model,unifiedCatalog:catalog,allocateId:()=>"link"});
 assert.equal(catalog.pageId,"current");assert.throws(()=>ctl.command({kind:"unifiedReference",key:"note:same"}));
 assert.equal(model.active().length,0);
});
test("out-of-range pagination is empty and never substitutes another selection",()=>{
 const {catalog,update}=setup();
 const first=catalog.search({category:"works",limit:1});assert.equal(first.total,2);assert.equal(first.nextOffset,1);
 update({library:[],works:[]});
 const empty=catalog.search({category:"works",limit:1,offset:first.nextOffset});
 assert.equal(empty.total,0);assert.equal(empty.nextOffset,null);assert.deepEqual(empty.entries,[]);
 assert.throws(()=>catalog.select(first.entries[0].key),{code:"NOT_FOUND"});
});
