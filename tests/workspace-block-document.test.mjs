import test from "node:test";
import assert from "node:assert/strict";
import {createBlockDocument,createDocumentFromOutline} from "../js/workspace/domain/block-document.js";
import {BLOCK_TYPES,emptyPayload,textContent,validatePayload} from "../js/workspace/domain/block-schema.js";
import {createPageDocuments} from "../js/workspace/application/page-documents.js";
const scope={scopeKind:"project",projectId:"p"};
const make=()=>createBlockDocument({pageId:"page",scope});
const paragraph=(d,id,text)=>d.insert({id,payload:{content:textContent(text)}});
const ref={kind:"workProject",scopeKind:"project",projectId:"p",id:"work"};
const citation={literal:"Texto ficticio",sourceRef:ref,edition:{title:"Edición de prueba"},locator:{kind:"page",value:"12"}};
test("registry has ten canonical types; atomic refs need explicit payload",()=>{
 assert.equal(BLOCK_TYPES.length,10);assert.throws(()=>emptyPayload("citationRef"));
 const d=make();for(const type of BLOCK_TYPES.slice(0,6))d.insert({id:type,type});assert.equal(d.active().length,6);
});
test("template seeding only once per page and scope",()=>{
 let id=0;const store=createPageDocuments({scope,allocateId:()=>"b"+ ++id});
 const p={id:"page",status:"active",outline:["Objeto","Problema"]};const d=store.open(p);
 assert.deepEqual(d.active().map(b=>b.payload.content[0].text),p.outline);
 paragraph(d,"custom","Texto");assert.equal(store.open({...p,outline:["Otra"]}),d);assert.equal(d.active().length,3);
 const other=createPageDocuments({scope:{scopeKind:"personal"},allocateId:()=>"x"+ ++id});assert.equal(other.open(p).active().length,2);
});
test("reorder and duplicate preserve source ID and allocate independent new ID",()=>{
 const d=make();paragraph(d,"a","A");paragraph(d,"b","B");d.move("b","a");d.duplicate("b","c");
 assert.deepEqual(d.active().map(b=>b.id),["b","c","a"]);assert.equal(d.get("c").payload.content[0].text,"B");
});
test("split and join retain first ID and preserve marks and Unicode",()=>{
 const d=make();d.insert({id:"a",payload:{content:[{text:"A🙂B",marks:[{type:"bold"}]}]}});
 const before=d.snapshot();assert.throws(()=>d.splitParagraph("a","bad",2));assert.deepEqual(d.snapshot(),before);
 const [a,b]=d.splitParagraph("a","b",3);assert.equal(a.payload.content[0].text,"A🙂");assert.equal(b.payload.content[0].text,"B");assert.equal(b.payload.content[0].marks[0].type,"bold");
 d.joinParagraphs("a","b");assert.equal(d.get("a").payload.content.map(s=>s.text).join(""),"A🙂B");assert.equal(d.get("b").status,"trashed");
});
test("incompatible joins and duplicate ID fail without mutation",()=>{
 const d=make();paragraph(d,"a","A");d.insert({id:"b",type:"heading"});const old=d.snapshot(),rev=d.structureRevision;
 assert.throws(()=>d.joinParagraphs("a","b"));assert.throws(()=>paragraph(d,"a","duplicate"));assert.deepEqual(d.snapshot(),old);assert.equal(d.structureRevision,rev);
});
test("citation snapshot is immutable and duplicate keeps exact reference",()=>{
 const d=make();const input=JSON.parse(JSON.stringify(citation));d.insert({id:"c",type:"citationRef",payload:input});input.literal="Changed";assert.equal(d.get("c").payload.literal,"Texto ficticio");
 assert.throws(()=>d.update("c",citation));d.duplicate("c","copy");assert.deepEqual(d.get("copy").payload,d.get("c").payload);
});
test("reject cross-project references and malformed source evidence",()=>{
 const d=make();assert.throws(()=>d.insert({id:"r",type:"noteRef",payload:{ref:{kind:"note",scopeKind:"project",projectId:"other",id:"n"}}}));
 assert.throws(()=>d.insert({id:"c",type:"citationRef",payload:{...citation,locator:{kind:"page",value:""}}}));
 d.insert({id:"w",type:"workRef",payload:{ref:{kind:"workLibrary",scopeKind:"library",id:"w"}}});assert.equal(d.active().length,1);
});
test("invalid links, arbitrary attributes and oversized Unicode payloads reject",()=>{
 const d=make();assert.throws(()=>d.insert({id:"a",payload:{content:[{text:"x",marks:[{type:"link",href:"javascript:alert(1)"}]}]}}));
 assert.throws(()=>d.insert({id:"b",payload:{content:[],html:"<script>"}}));
 assert.throws(()=>paragraph(d,"c","漢".repeat(12000)));assert.equal(d.active().length,0);
});
test("unknown block payload preserved and document locked against mutation",()=>{
 const d=createBlockDocument({pageId:"page",scope,initial:[{id:"future",pageId:"page",rank:1024,revision:1,schemaVersion:1,status:"active",type:"future",typeVersion:2,payload:{future:{a:[1,"x"]}}}]});
 assert.equal(d.readOnly,true);assert.equal(JSON.stringify(d.snapshot()[0].payload),'{"future":{"a":[1,"x"]}}');assert.throws(()=>d.trash("future"));assert.throws(()=>paragraph(d,"a","A"));
});
test("trash and restore preserve identity and payload",()=>{
 const d=make();paragraph(d,"a","A");d.trash("a");assert.equal(d.active().length,0);d.restore("a");assert.equal(d.active()[0].id,"a");assert.equal(d.get("a").payload.content[0].text,"A");
});
test("initial records reject other page and duplicate IDs",()=>{
 const d=make();paragraph(d,"a","A");const b=d.get("a");assert.throws(()=>createBlockDocument({pageId:"another",scope,initial:[b]}));assert.throws(()=>createBlockDocument({pageId:"page",scope,initial:[b,b]}));
});
