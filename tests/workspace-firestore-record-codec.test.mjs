import test from "node:test";
import assert from "node:assert/strict";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {workspaceDocumentPath,decodeWorkspaceRoot,decodePageRecord,encodePageRecord,validateCompletePageTree,decodeBlockRecord,encodeBlockRecord,decodeCheckpointRecord,encodeCheckpointRecord,encodeImportedBlockRecord,encodeImportedCheckpointRecord} from "../js/workspace/application/firestore-record-codec.js";
const scope={scopeKind:"project",projectId:"p"},personal={scopeKind:"personal"};
const t={seconds:10,nanoseconds:123456789},u={seconds:11,nanoseconds:0};
const pages=createPageTree([{id:"a",title:"A",parentPageId:null,rank:1024,status:"active",revision:1},{id:"b",title:"B",parentPageId:"a",rank:1024,status:"active",revision:2}]);
const pm={schemaVersion:1,structureRevision:3,createdAt:t,updatedAt:u};
const bm={lastOperationId:"op",lastOperationKind:"save",createdAt:t,updatedAt:u};
const block=createBlockDocument({pageId:"a",scope,initial:[{id:"x",pageId:"a",rank:1024,status:"active",revision:2,schemaVersion:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Texto"}]}}]}).get("x");
const history={id:"history",blockId:"x",pageId:"a",baseRevision:2,targetRevision:2,reason:"named",label:"Primera versión",snapshot:block,createdAt:10123};
const hm={schemaVersion:1,operationId:"named",createdAt:t};
const err=(fn,code)=>assert.throws(fn,e=>e.code===code);
test("derive exact project and personal paths without accepting arbitrary routes",()=>{assert.deepEqual(workspaceDocumentPath("A",scope,"wsBlocks","x"),["users","A","projects","p","wsBlocks","x"]);assert.deepEqual(workspaceDocumentPath("A",personal,"wsPages","a"),["users","A","workspace","personal","wsPages","a"]);err(()=>workspaceDocumentPath("A",scope,"notes","x"),"INVALID");err(()=>workspaceDocumentPath("A",scope,"wsBlocks","../x"),"INVALID");err(()=>workspaceDocumentPath("A",scope,"wsBlocks","__reserved__"),"INVALID");});
test("project root extracts metadata without modifying legacy fields",()=>{const p={workspaceVersion:1,status:"active",treeRevision:7,researchQuestion:"Existente"};assert.deepEqual(decodeWorkspaceRoot(scope,p),{treeRevision:7,status:"active",writable:true});assert.equal(p.researchQuestion,"Existente");});
test("lifecycle root states fail closed",()=>{assert.equal(decodeWorkspaceRoot(scope,{workspaceVersion:1,status:"paused",treeRevision:1}).writable,false);assert.equal(decodeWorkspaceRoot(personal,{schemaVersion:1,status:"archived",treeRevision:1}).writable,false);err(()=>decodeWorkspaceRoot(scope,{status:"active",treeRevision:1}),"READ_ONLY");err(()=>decodeWorkspaceRoot(scope,{workspaceVersion:1,status:"active",treeRevision:1,deleting:true}),"NOT_FOUND");err(()=>decodeWorkspaceRoot(personal,{schemaVersion:1,status:"purging",treeRevision:1}),"NOT_FOUND");});
test("page codec preserves metadata separately and uses path ID",()=>{const p=pages.get("b"),physical=encodePageRecord(p,pm),decoded=decodePageRecord("b",physical);assert.ok(!Object.hasOwn(physical,"id"));assert.deepEqual(decoded.record,p);assert.deepEqual(decoded.metadata,pm);assert.ok(!Object.hasOwn(decoded.record,"structureRevision"));});
test("complete tree validation rejects orphan and cycle",()=>{const a=decodePageRecord("a",encodePageRecord(pages.get("a"),pm)),b=decodePageRecord("b",encodePageRecord(pages.get("b"),pm));assert.equal(validateCompletePageTree([a,b]).visible("b"),true);assert.throws(()=>validateCompletePageTree([b]));assert.throws(()=>validateCompletePageTree([a,{record:{...b.record,parentPageId:"b"}}]));});
test("page decode rejects forged fields and unsupported schema",()=>{const p=encodePageRecord(pages.get("a"),pm);err(()=>decodePageRecord("a",{...p,uid:"B"}),"INVALID");err(()=>decodePageRecord("a",{...p,id:"b"}),"INVALID");err(()=>decodePageRecord("a",{...p,schemaVersion:2}),"UNSUPPORTED");err(()=>decodePageRecord("a",{...p,title:" A "}),"INVALID");});
test("block codec preserves payload and strips operational metadata",()=>{const physical=encodeBlockRecord(block,bm,scope),d=decodeBlockRecord("x",physical,scope);assert.deepEqual(d.record,block);assert.deepEqual(d.metadata,bm);assert.equal(d.readOnly,false);assert.equal(Object.hasOwn(d.record,"lastOperationId"),false);assert.equal(Object.hasOwn(physical,"id"),false);});
test("block replay operation class cannot be omitted or forged",()=>{const p=encodeBlockRecord(block,bm,scope);err(()=>decodeBlockRecord("x",{...p,lastOperationKind:"other"},scope),"INVALID");err(()=>decodeBlockRecord("x",{...p,lastOperationId:null},scope),"INVALID");const q=encodeBlockRecord(block,{...bm,lastOperationId:null,lastOperationKind:null},scope);assert.equal(decodeBlockRecord("x",q,scope).metadata.lastOperationId,null);});
test("unknown block type is preserved read-only and cannot be encoded",()=>{const p=encodeBlockRecord(block,bm,scope),d=decodeBlockRecord("x",{...p,typeVersion:2,payload:{future:"value"}},scope);assert.equal(d.readOnly,true);assert.equal(d.record.payload.future,"value");err(()=>encodeBlockRecord(d.record,d.metadata,scope),"READ_ONLY");});
test("cross-project reference rejected by canonical validator",()=>{const p=encodeBlockRecord(block,bm,scope);assert.throws(()=>decodeBlockRecord("x",{...p,type:"pageRef",payload:{ref:{kind:"page",scopeKind:"project",projectId:"other",id:"y"}}},scope));});
test("reject null pending timestamp, wrong order and precision",()=>{const p=encodeBlockRecord(block,bm,scope);err(()=>decodeBlockRecord("x",{...p,updatedAt:null},scope),"INVALID");err(()=>decodeBlockRecord("x",{...p,updatedAt:{seconds:9,nanoseconds:0}},scope),"INVALID");err(()=>decodeBlockRecord("x",{...p,updatedAt:{seconds:12,nanoseconds:1000000000}},scope),"INVALID");});
test("checkpoint codec preserves nanosecond metadata and canonical evidence",()=>{const p=encodeCheckpointRecord(history,hm,scope),d=decodeCheckpointRecord("history",p,scope);assert.deepEqual(d.record,history);assert.deepEqual(d.metadata,hm);assert.deepEqual(encodeCheckpointRecord(d.record,d.metadata,scope),p);});
test("checkpoint rejects mismatched target, revision and physical ID",()=>{const p=encodeCheckpointRecord(history,hm,scope);err(()=>decodeCheckpointRecord("history",{...p,targetId:"other"},scope),"INVALID");err(()=>decodeCheckpointRecord("history",{...p,baseRevision:1,targetRevision:1},scope),"INVALID");err(()=>decodeCheckpointRecord("[synthetic]",p,scope),"INVALID");});
test("checkpoint rejects forged date and unknown history kind",()=>{err(()=>encodeCheckpointRecord({...history,createdAt:999},hm,scope),"INVALID");const p=encodeCheckpointRecord(history,hm,scope);err(()=>decodeCheckpointRecord("history",{...p,targetType:"page"},scope),"INVALID");});
test("automatic destructive checkpoint requires exactly one revision increment",()=>{const {label,...h}=history;const p=encodeCheckpointRecord({...h,reason:"archive",targetRevision:3},hm,scope);assert.equal(decodeCheckpointRecord("history",p,scope).record.targetRevision,3);err(()=>decodeCheckpointRecord("history",{...p,targetRevision:4},scope),"INVALID");});

test("paired page operation markers remain transport metadata",()=>{const m={...pm,lastStructureOperationId:"archive-1",lastStructureBlockId:"x"};const physical=encodePageRecord(pages.get("a"),m),d=decodePageRecord("a",physical);assert.deepEqual(d.metadata,m);assert.deepEqual(d.record,pages.get("a"));assert.ok(!Object.hasOwn(d.record,"lastStructureBlockId"));});
test("partial or invalid structural metadata rejected",()=>{const p=encodePageRecord(pages.get("a"),pm);err(()=>decodePageRecord("a",{...p,lastStructureOperationId:"op"}),"INVALID");err(()=>encodePageRecord(pages.get("a"),{...pm,lastStructureOperationId:"op",lastStructureBlockId:"../bad"}),"INVALID");});

test("content restore checkpoint retains source identity as transport metadata",()=>{const {label,...h}=history,r={...h,reason:"restoreCheckpoint",targetRevision:3},m={...hm,sourceCheckpointId:"older"};const d=decodeCheckpointRecord(r.id,encodeCheckpointRecord(r,m,scope),scope);assert.deepEqual(d.record,r);assert.deepEqual(d.metadata,m);});
test("restore checkpoint rejects missing and self-referential source",()=>{const {label,...h}=history,r={...h,reason:"restoreCheckpoint",targetRevision:3};err(()=>encodeCheckpointRecord(r,hm,scope),"INVALID");err(()=>encodeCheckpointRecord(r,{...hm,sourceCheckpointId:r.id},scope),"INVALID");});

test("root creation markers retained without modifying legacy root",()=>{const p={workspaceVersion:1,status:"active",treeRevision:2,lastTreeOperationId:"create-1",lastTreePageId:"new-page",title:"Legacy"};assert.deepEqual(decodeWorkspaceRoot(scope,p),{treeRevision:2,status:"active",writable:true,lastTreeOperationId:"create-1",lastTreePageId:"new-page"});assert.equal(p.title,"Legacy");});
test("root markers must be a complete safe pair",()=>{const p={workspaceVersion:1,status:"active",treeRevision:2};err(()=>decodeWorkspaceRoot(scope,{...p,lastTreeOperationId:"op"}),"INVALID");err(()=>decodeWorkspaceRoot(scope,{...p,lastTreeOperationId:"op",lastTreePageId:"../bad"}),"INVALID");});

test("archive-only checkpoint preserves historical content with explicit absent operational provenance",()=>{
 const {label,...h}=history,r={...h,reason:"restoreCheckpoint",targetRevision:3};
 const physical=encodeImportedCheckpointRecord(r,scope),decoded=decodeCheckpointRecord(r.id,physical,scope);
 assert.deepEqual(decoded.record,r);assert.deepEqual(decoded.metadata,{schemaVersion:1,operationId:null,createdAt:{seconds:10,nanoseconds:123000000},sourceCheckpointId:null,importedArchive:true});
 err(()=>encodeCheckpointRecord(r,decoded.metadata,scope),"INVALID");
 for(const change of [{importedArchive:false},{operationId:"fabricated"},{sourceCheckpointId:"fabricated"}])err(()=>decodeCheckpointRecord(r.id,{...physical,...change},scope),"INVALID");
 err(()=>decodeCheckpointRecord(r.id,physical,personal),"INVALID");
});
test("archive-only block encoder resets replay metadata and rejects unknown versions and nonproject destination",()=>{
 const times={createdAt:t,updatedAt:u},physical=encodeImportedBlockRecord(block,times,scope);
 assert.deepEqual(decodeBlockRecord(block.id,physical,scope).record,block);
 assert.equal(physical.lastOperationId,null);assert.equal(physical.lastOperationKind,null);
 err(()=>encodeImportedBlockRecord({...block,typeVersion:99,payload:{future:"value"}},times,scope),"READ_ONLY");
 err(()=>encodeImportedBlockRecord(block,{...times,lastOperationId:"old"},scope),"INVALID");
 err(()=>encodeImportedBlockRecord(block,times,personal),"INVALID");
});
test("imported named checkpoint keeps label but no historical operation ID",()=>{
 const physical=encodeImportedCheckpointRecord(history,scope),d=decodeCheckpointRecord(history.id,physical,scope);
 assert.deepEqual(d.record,history);assert.equal(d.metadata.operationId,null);assert.equal(d.metadata.importedArchive,true);
 assert.equal(Object.hasOwn(d.metadata,"sourceCheckpointId"),false);
 const {importedArchive,...unmarked}=physical;err(()=>decodeCheckpointRecord(history.id,unmarked,scope),"INVALID");
});
