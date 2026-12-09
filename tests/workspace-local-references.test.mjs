import test from "node:test";
import assert from "node:assert/strict";
import {createLocalReferenceCatalog} from "../js/workspace/application/local-reference-catalog.js";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {createNativeEditorSession} from "../js/workspace/application/native-editor-session.js";
const scope={scopeKind:"project",projectId:"p"};
const sourceRef={kind:"workProject",...scope,id:"w"};
function setup(){
 const pages=createPageTree();pages.create({id:"a",title:"Actual"});pages.create({id:"b",title:"Otra"});
 const fixture={synthetic:true,sources:[{id:"w",projectId:"p",title:"Obra ficticia",text:"cuerpo"},{id:"x",projectId:"q",title:"Ajena"},{id:"lib",scopeKind:"library",title:"Común ficticia"}],notes:[
 {id:"n",projectId:"p",title:"Nota ficticia",text:"no duplicar",revision:2,citations:[{id:"c",synthetic:true,literal:"Literal ficticio",sourceRef,edition:{title:"Edición ficticia"},locator:{kind:"page",value:"9"}}]},
 {id:"other",projectId:"q",title:"Otra nota",revision:1}
 ]};
 return {pages,fixture,catalog:createLocalReferenceCatalog({scope,pages,fixture,pageId:"a"})};
}
test("catalog rejects non-synthetic context",()=>{const {pages,fixture}=setup();assert.throws(()=>createLocalReferenceCatalog({scope,pages,fixture:{...fixture,synthetic:false},pageId:"a"}));});
test("only same-scope visible pages and no self reference in picker",()=>{const {pages,catalog}=setup();assert.deepEqual(catalog.entries("pageRef").map(x=>x.id),["b"]);pages.trash("b");assert.equal(catalog.entries("pageRef").length,0);assert.throws(()=>catalog.select("pageRef","b"));});
test("project sources and notes isolated; personal only sees shared library",()=>{const {pages,fixture,catalog}=setup();assert.deepEqual(catalog.entries("workRef").map(x=>x.id),["w","lib"]);assert.deepEqual(catalog.entries("noteRef").map(x=>x.id),["n"]);const personal=createLocalReferenceCatalog({scope:{scopeKind:"personal"},pages,fixture,pageId:"a"});assert.deepEqual(personal.entries("workRef").map(x=>x.id),["lib"]);assert.equal(personal.entries("noteRef").length,0);assert.equal(personal.entries("citationRef").length,0);assert.equal(personal.resolve(sourceRef),null);});
test("live reference title follows original, archive does not destroy link",()=>{const {pages,catalog}=setup();const entry=catalog.select("pageRef","b");const block={type:entry.type,payload:entry.payload};pages.rename("b","Renombrada");assert.equal(catalog.describe(block).title,"Renombrada");pages.trash("b");assert.equal(catalog.describe(block).available,false);pages.restore("b");assert.equal(catalog.describe(block).available,true);assert.equal(block.payload.ref.id,"b");});
test("note payload contains identifier only, not body or title",()=>{const {catalog}=setup();const entry=catalog.select("noteRef","n");assert.deepEqual(JSON.parse(JSON.stringify(entry.payload)),{ref:{kind:"note",...scope,id:"n"}});assert.equal(catalog.resolve(entry.payload.ref).text,"no duplicar");});
test("citation contains exact snapshot and revision; no auto-generated provenance",()=>{const {fixture,catalog}=setup();const entry=catalog.select("citationRef","c");assert.equal(entry.payload.noteRevision,2);assert.equal(entry.payload.literal,"Literal ficticio");fixture.notes[0].citations[0].literal="Modificado";assert.equal(entry.payload.literal,"Literal ficticio");assert.equal(entry.payload.locator.value,"9");});
test("missing source and malformed locator exclude citation",()=>{const {fixture,catalog}=setup();fixture.notes[0].citations[0].locator.value="";assert.equal(catalog.entries("citationRef").length,0);fixture.notes[0].citations[0].locator.value="9";fixture.sources.shift();assert.equal(catalog.entries("citationRef").length,0);});
test("duplicate target identifiers are not selectable",()=>{const {fixture,catalog}=setup();fixture.sources.push({...fixture.sources[0]});assert.throws(()=>catalog.select("workRef","w"));assert.equal(catalog.resolve(sourceRef),null);assert.equal(catalog.entries("citationRef").length,0);});
test("insert citation is atomic and redo preserves identity and payload",()=>{const {catalog}=setup(),d=createBlockDocument({pageId:"a",scope}),s=createNativeEditorSession(d),entry=catalog.select("citationRef","c");s.structural(()=>d.insert({id:"b",type:entry.type,payload:entry.payload}));assert.throws(()=>d.update("b",entry.payload));s.undo();assert.equal(d.get("b"),null);s.redo();assert.deepEqual(d.get("b").payload,entry.payload);});
