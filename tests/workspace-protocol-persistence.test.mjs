import test from "node:test";
import assert from "node:assert/strict";
import {readPersistedProtocol,planPersistedProtocolRevision,protocolPersistencePath} from "../js/workspace/application/protocol-persistence.js";
import {isAccountPurgeDescendantPath} from "../js/workspace/application/workspace-account-purge-plan.js";
import {planWorkspacePurgeStep} from "../js/workspace/application/workspace-lifecycle-plan.js";
const actor={uid:"alice",emailVerified:true},scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},t={seconds:1,nanoseconds:0};
const setup=()=>({account:{},accountFence:null,scopeFence:null,root:{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation",researchQuestion:"Pregunta canónica"},complete:true,records:[]});
const read=o=>readPersistedProtocol({actor,request,observation:o});
const edit=(o,operationId="op1",expectedRevision=0,problem="Problema")=>planPersistedProtocolRevision({actor,request:{...request,operationId,expectedRevision,state:{templateId:"analytic",fields:{problem}}},observation:o});
function apply(o,plan){
 for(const w of plan.writes){
  const id=w.path.at(-1),data={...w.fields,...Object.fromEntries(w.serverTimestampFields.map(k=>[k,t]))},i=o.records.findIndex(r=>r.id===id);
  assert.equal(i===-1,w.method==="create");
  if(i<0)o.records.push({id,data});else o.records[i]={id,data};
 }
}
test("initial read is blank without writes; first revision stores separate history and no duplicated question",()=>{
 const o=setup();assert.equal(read(o).current.revision,0);assert.equal(read(o).question,"Pregunta canónica");
 const p=edit(o);assert.equal(p.writes.length,3);assert.ok(!JSON.stringify(p.writes).includes("Pregunta canónica"));apply(o,p);
 const next=read(o);assert.equal(next.current.revision,1);assert.equal(next.current.state.fields.problem,"Problema");assert.equal(next.history.length,2);
 o.root.researchQuestion="Nueva pregunta";assert.equal(read(o).question,"Nueva pregunta");
});
test("append only revision and CAS conflict, no-op does not write",()=>{
 const o=setup();apply(o,edit(o));const p=edit(o,"op2",1,"Segundo");assert.equal(p.writes.length,2);apply(o,p);
 assert.throws(()=>edit(o,"stale",1,"Tercero"),{code:"CONFLICT"});
 assert.deepEqual(edit(o,"noop",2,"Segundo").writes,[]);assert.equal(read(o).history.length,3);
});
test("historical operation replay is exact and never reported as current",()=>{
 const o=setup();apply(o,edit(o));apply(o,edit(o,"op2",1,"Segundo"));
 const p=edit(o);assert.equal(p.replayed,true);assert.equal(p.revision,1);assert.equal(p.currentRevision,2);assert.deepEqual(p.writes,[]);
 assert.throws(()=>edit(o,"op1",0,"Distinto"),{code:"CONFLICT"});
});
test("corrupt head, incomplete or unknown records, duplicate operation and noncanonical history fail closed",()=>{
 const cases=[o=>o.records.pop(),o=>o.records.push({id:"foreign",data:{}}),o=>o.complete=false,o=>o.records.find(r=>r.id==="r1").data.state={templateId:"free",fields:{}},o=>o.records.find(r=>r.id==="r2").data.operationId="op1"];
 for(const change of cases){const o=setup();apply(o,edit(o));apply(o,edit(o,"op2",1,"Segundo"));change(o);assert.throws(()=>read(o),{code:"INVALID"});}
});
test("account and scope tombstones deny both read and write; archived history read only",()=>{
 for(const field of ["accountFence","scopeFence"]){const o=setup();o[field]={};assert.throws(()=>read(o),{code:"NOT_FOUND"});assert.throws(()=>edit(o),{code:"NOT_FOUND"});}
 const o=setup();apply(o,edit(o));o.root.status="archived";assert.equal(read(o).writable,false);assert.throws(()=>edit(o,"new",1,"X"),{code:"READ_ONLY"});
 o.root.workspaceActivationId="other";assert.throws(()=>read(o),{code:"CONFLICT"});
});
test("protocol history is a project-only purge descendant, not personal or another account",()=>{
 const path=protocolPersistencePath("alice",scope,"r1");
 assert.equal(isAccountPurgeDescendantPath(path,"alice"),true);assert.equal(isAccountPurgeDescendantPath(path,"bob"),false);
 assert.equal(isAccountPurgeDescendantPath(["users","alice","workspace","personal","wsProtocol","r1"],"alice"),false);
 assert.throws(()=>protocolPersistencePath("alice",{scopeKind:"personal"},"r1"),{code:"INVALID"});
 const job={schemaVersion:1,state:"purging",operationId:"purge",activationId:"activation",deletedCount:0,createdAt:t,updatedAt:t};
 const p=planWorkspacePurgeStep({actor,request:{scope,operationId:"purge",activationId:"activation"},observation:{root:{...setup().root,purging:true,purgeOperationId:"purge"},job,accountFence:null,inventory:{complete:true,paths:[path],unknownDescendants:false,hasMore:false}}});
 assert.deepEqual(p.writes[0],{method:"delete",path});
});
