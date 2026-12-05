import test from "node:test";
import assert from "node:assert/strict";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {encodePageRecord,encodeBlockRecord,encodeCheckpointRecord} from "../js/workspace/application/firestore-record-codec.js";
import {planFirestoreCheckpointRestore} from "../js/workspace/application/firestore-checkpoint-restore-plan.js";
const scope={scopeKind:"project",projectId:"p"},actor={uid:"A",emailVerified:true},t={seconds:1,nanoseconds:0};
const b=(text,revision,extra={})=>({id:"x",pageId:"a",rank:1024,status:"active",revision,schemaVersion:1,type:"paragraph",typeVersion:1,payload:{content:[{text}]},...extra});
function setup(reason="join",current=b("AlphaBeta",2),prior=b("Alpha",1)){
 const operation={operationId:"restore-1",pageId:"a",blockId:"x",expectedRevision:current.revision,checkpointId:"old-history"};
 const page=createPageTree([{id:"a",title:"A",parentPageId:null,rank:1024,status:"active",revision:1}]).get("a");
 return {actor,scope,operation,observation:{root:{workspaceVersion:1,status:"active",treeRevision:1},complete:true,
  pages:[{id:"a",data:encodePageRecord(page,{schemaVersion:1,structureRevision:2,createdAt:t,updatedAt:t})}],
  block:encodeBlockRecord(current,{lastOperationId:"edit-1",lastOperationKind:"structure",createdAt:t,updatedAt:t},scope),
  source:encodeCheckpointRecord({id:"old-history",blockId:"x",pageId:"a",baseRevision:prior.revision,targetRevision:prior.revision+(reason==="named"?0:1),reason,snapshot:prior,createdAt:1000,...(reason==="named"?{label:"Original"}:{})},{schemaVersion:1,operationId:"complex-1",createdAt:t,...(reason==="restoreCheckpoint"?{sourceCheckpointId:"earlier"}:{})},scope),
  reservation:{id:"new-history",exists:false}}};
}
const err=(fn,code)=>assert.throws(fn,e=>e.code===code);
// Domain payload maps deliberately have null prototypes. Compare exact JSON
// values without requiring ordinary Object.prototype in these fixtures.
const assertPayload=(actual,expected)=>assert.deepEqual(JSON.parse(JSON.stringify(actual)),expected);
test("join and split checkpoints with opaque physical IDs restore only selected block",()=>{for(const reason of ["join","split"]){const p=planFirestoreCheckpointRestore(setup(reason));assert.equal(p.writes.length,2);assert.deepEqual(p.writes[0].path,["users","A","projects","p","wsBlocks","x"]);assertPayload(p.writes[0].fields.payload,{content:[{text:"Alpha"}]});assert.equal(p.blockRevision,3);assert.ok(!Object.hasOwn(p.writes[0].fields,"rank"));assert.ok(!Object.hasOwn(p.writes[0].fields,"status"));assert.equal(p.writes[1].fields.sourceCheckpointId,"old-history");assert.equal(p.writes[1].fields.snapshot.payload.content[0].text,"AlphaBeta");}});
test("historical named and previous restoration checkpoints use the same protocol",()=>{for(const reason of ["named","restoreCheckpoint"]){const p=planFirestoreCheckpointRestore(setup(reason));assert.equal(p.writes[1].fields.reason,"restoreCheckpoint");assert.equal(p.writes[1].fields.targetRevision,3);}});
test("restore with identical content still creates revision and checkpoint",()=>{const p=planFirestoreCheckpointRestore(setup("split",b("Alpha",2)));assert.equal(p.blockRevision,3);assert.equal(p.writes.length,2);});
test("stale revision and future history rejected",()=>{const s=setup();s.operation.expectedRevision=1;err(()=>planFirestoreCheckpointRestore(s),"CONFLICT");err(()=>planFirestoreCheckpointRestore(setup("join",b("Current",2),b("Future",3))),"CONFLICT");});
test("different type conversion requires structural restore",()=>{const s=setup("convertSlash",b("",2,{type:"heading",payload:{level:2,content:[]}}),b("/",1));err(()=>planFirestoreCheckpointRestore(s),"READ_ONLY");});
test("archived block cannot be revived by restoring payload",()=>{err(()=>planFirestoreCheckpointRestore(setup("join",b("Alpha",2,{status:"trashed"}))),"NOT_FOUND");});
test("cross-block or cross-page history denied",()=>{const s=setup();s.observation.source={...s.observation.source,targetId:"other",snapshot:{...s.observation.source.snapshot,id:"other"}};err(()=>planFirestoreCheckpointRestore(s),"NOT_FOUND");const q=setup();q.observation.source={...q.observation.source,pageId:"other",snapshot:{...q.observation.source.snapshot,pageId:"other"}};err(()=>planFirestoreCheckpointRestore(q),"NOT_FOUND");});
test("missing source and reservation collision rejected",()=>{const s=setup();s.observation.source=null;err(()=>planFirestoreCheckpointRestore(s),"NOT_FOUND");const q=setup();q.observation.reservation.exists=true;err(()=>planFirestoreCheckpointRestore(q),"CONFLICT");q.observation.reservation={id:"old-history",exists:false};err(()=>planFirestoreCheckpointRestore(q),"CONFLICT");});
test("archived page and inactive root deny restoration",()=>{const s=setup();s.observation.pages[0].data={...s.observation.pages[0].data,status:"trashed"};err(()=>planFirestoreCheckpointRestore(s),"NOT_FOUND");const q=setup();q.observation.root.status="archived";err(()=>planFirestoreCheckpointRestore(q),"READ_ONLY");});
test("reserved operation identity and partial inventory rejected",()=>{const s=setup();s.operation.operationId="edit-1";err(()=>planFirestoreCheckpointRestore(s),"CONFLICT");const q=setup();q.observation.complete=false;err(()=>planFirestoreCheckpointRestore(q),"INVALID");});
test("historical role is restored without altering current rank",()=>{const prior=b("Old",1,{payload:{content:[{text:"Old"}],semanticRole:"hypothesis"}}),current=b("New",2,{rank:4096,payload:{content:[{text:"New"}],semanticRole:"reflection"}});const p=planFirestoreCheckpointRestore(setup("named",current,prior));assert.equal(p.writes[0].fields.payload.semanticRole,"hypothesis");assert.equal(p.writes[1].fields.snapshot.rank,4096);assert.equal(p.writes[1].fields.snapshot.payload.semanticRole,"reflection");});
test("immutable plan contains server timestamp instructions and no authorization",()=>{const s=setup(),before=JSON.stringify(s),p=planFirestoreCheckpointRestore(s);assert.equal(JSON.stringify(s),before);assert.ok(Object.isFrozen(p.writes[1].fields.snapshot.payload));assert.deepEqual(p.writes[1].serverTimestampFields,["createdAt"]);assert.equal(p.authorized,false);assert.equal(p.clientRulesSupported,false);});
