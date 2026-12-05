import test from "node:test";
import assert from "node:assert/strict";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {encodePageRecord,encodeBlockRecord} from "../js/workspace/application/firestore-record-codec.js";
import {planFirestorePageMovement,planFirestoreBlockMovement} from "../js/workspace/application/firestore-movement-plan.js";
const scope={scopeKind:"project",projectId:"p"},actor={uid:"A",emailVerified:true},t={seconds:1,nanoseconds:0};
const page=(id,parentPageId=null,rank=1024,status="active")=>({id,title:id,parentPageId,rank,status,revision:1});
const block=(id,rank,type="paragraph",payload={content:[{text:id}]},status="active")=>({id,pageId:"a",rank,status,revision:1,schemaVersion:1,type,typeVersion:1,payload});
function base(pages=[page("a"),page("child","a"),page("b",null,2048)]){
 return {actor,scope,observation:{root:{workspaceVersion:1,status:"active",treeRevision:1,title:"Legacy"},complete:true,pages:createPageTree(pages).snapshot().map(p=>({id:p.id,data:encodePageRecord(p,{schemaVersion:1,structureRevision:1,createdAt:t,updatedAt:t})}))}};
}
function tree(pages){return {...base(pages),operation:{operationId:"move-page",expectedTreeRevision:1,intent:{kind:"move",id:"a",parentPageId:"b",beforeId:null}}};}
function doc(blocks=[block("x",1024),block("y",2048),block("z",3072)]){
 const s=base(),model=createBlockDocument({pageId:"a",scope,initial:blocks});
 s.observation.blocks=model.snapshot().map(b=>({id:b.id,data:encodeBlockRecord(b,{lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t},scope)}));
 s.observation.completeBlocks=true;s.operation={operationId:"move-block",pageId:"a",expectedStructureRevision:1,expectedRevisions:blocks.map(b=>({id:b.id,revision:b.revision})),intent:{kind:"move",id:"z",beforeId:"x"}};return s;
}
const err=(fn,code)=>assert.throws(fn,e=>e.code===code);
test("move subtree by changing parent page only and root counter",()=>{const p=planFirestorePageMovement(tree());assert.equal(p.writes.length,2);assert.deepEqual(p.changedIds,["a"]);assert.equal(p.writes[1].fields.parentPageId,"b");assert.equal(p.writes[1].fields.revision,2);assert.equal(p.writes[0].fields.treeRevision,2);assert.equal(p.writes[1].path.at(-1),"a");assert.equal(p.authorized,false);assert.equal(p.clientRulesSupported,false);assert.ok(p.writes.every(w=>w.method==="update"));});
test("moving under descendant and exceeding depth fail before writes",()=>{const s=tree();s.operation.intent.parentPageId="child";err(()=>planFirestorePageMovement(s),"INVALID");const deep=tree([page("a"),page("child","a"),...Array.from({length:7},(_,i)=>page("p"+i,i?"p"+(i-1):null,2048))]);deep.operation.intent.parentPageId="p6";err(()=>planFirestorePageMovement(deep),"INVALID");});
test("archived destination cannot accept subtree",()=>{const s=tree([page("a"),page("b",null,2048,"trashed")]);err(()=>planFirestorePageMovement(s),"INVALID");});
test("tree revision mismatch and partial observation rejected",()=>{const s=tree();s.observation.root.treeRevision=2;err(()=>planFirestorePageMovement(s),"CONFLICT");s.observation.root.treeRevision=1;s.observation.complete=false;err(()=>planFirestorePageMovement(s),"INVALID");});
test("page no-op does not increment root or page revision",()=>{const s=tree();s.operation.intent.parentPageId=null;s.operation.intent.beforeId="b";const p=planFirestorePageMovement(s);assert.equal(p.noOp,true);assert.equal(p.treeRevision,1);assert.deepEqual(p.writes,[]);});
test("sparse block movement changes only rank and revision of target and page marker",()=>{const p=planFirestoreBlockMovement(doc());assert.deepEqual(p.changedIds,["z"]);assert.equal(p.writes.length,2);assert.deepEqual(p.writes[0].fields,{structureRevision:2,lastStructureOperationId:"move-block",lastStructureBlockId:"z"});assert.ok(p.writes[1].fields.rank<1024);assert.equal(p.writes[1].fields.revision,2);assert.ok(!Object.hasOwn(p.writes[1].fields,"payload"));assert.ok(!Object.hasOwn(p.writes[1].fields,"pageId"));});
test("dense interval rebalances bounded neighbours atomically without touching text",()=>{const p=planFirestoreBlockMovement(doc([block("x",1),block("y",2),block("z",3)]));assert.ok(p.changedIds.length>1&&p.changedIds.length<=16);assert.equal(p.writes.length,p.changedIds.length+1);assert.ok(p.writes.slice(1).every(w=>!Object.hasOwn(w.fields,"payload")));});
test("block no-op does not increment counter",()=>{const s=doc();s.operation.intent.beforeId=null;const p=planFirestoreBlockMovement(s);assert.equal(p.noOp,true);assert.equal(p.structureRevision,1);assert.deepEqual(p.writes,[]);});
test("whole revision vector including archived block required",()=>{const s=doc([block("x",1024),block("z",3072),block("trash",2048,"paragraph",{content:[]},"trashed")]);s.operation.expectedRevisions.pop();err(()=>planFirestoreBlockMovement(s),"CONFLICT");});
test("stale block revision and incomplete block observation rejected",()=>{const s=doc();s.operation.expectedRevisions[0].revision=2;err(()=>planFirestoreBlockMovement(s),"CONFLICT");s.operation.expectedRevisions[0].revision=1;s.observation.completeBlocks=false;err(()=>planFirestoreBlockMovement(s),"INVALID");});
test("moving page reference preserves captured payload and only changes position",()=>{const s=doc([block("x",1024),block("z",2048,"pageRef",{ref:{kind:"page",...scope,id:"b"}})]);const before=JSON.stringify(s);const p=planFirestoreBlockMovement(s);assert.equal(JSON.stringify(s),before);assert.equal(p.writes[1].path.at(-1),"z");assert.ok(!Object.hasOwn(p.writes[1].fields,"payload"));assert.ok(Object.isFrozen(p.writes[1].fields));});
test("wrong-page observation and forged operation kind denied",()=>{const s=doc();s.observation.blocks[0].data={...s.observation.blocks[0].data,pageId:"b"};err(()=>planFirestoreBlockMovement(s),"INVALID");const a=doc();a.operation.intent={kind:"archive",id:"z"};err(()=>planFirestoreBlockMovement(a),"INVALID");});
test("inactive scope and reused operation marker denied",()=>{const s=tree();s.observation.root.status="paused";err(()=>planFirestorePageMovement(s),"READ_ONLY");s.observation.root.status="active";s.observation.root.lastTreeOperationId="move-page";s.observation.root.lastTreePageId="a";err(()=>planFirestorePageMovement(s),"CONFLICT");});
