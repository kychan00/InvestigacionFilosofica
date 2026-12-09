import test from "node:test";
import assert from "node:assert/strict";
import {createFencedDescendantScanner} from "../scripts/qa/firebase-emulator/workspace-descendant-scan.mjs";
import {planAccountPurgeStep} from "../js/workspace/application/workspace-account-purge-plan.js";
const u=["users","A"],p=[...u,"projects","p"],personal=[...u,"workspace","personal"],scope={scopeKind:"project",projectId:"p"};
const key=JSON.stringify,prefix=(a,b)=>a.length<b.length&&a.every((v,i)=>v===b[i]);
function fixture(paths,options={}){
 const existing=new Set(paths.map(key)),all=()=>[...existing].map(JSON.parse);
 const list=(parent)=>[...new Set(all().filter(x=>prefix(parent,x)).map(x=>key(x.slice(0,parent.length+1))))].map(JSON.parse);
 const port={listCollections:async parent=>list(parent),listDocuments:async parent=>list(parent),exists:async path=>existing.has(key(path))};
 return {existing,scanner:createFencedDescendantScanner({port,...options}),port};
}
test("absent profile and missing project reference do not conceal allowed orphan notes",async()=>{
 const orphan=[...p,"notes","orphan"],s=fixture([orphan,[...u,"library","x"],["users","B","library","other"]]);
 const r=await s.scanner.account("A");assert.equal(r.complete,true);assert.equal(r.hasMore,false);
 assert.deepEqual(r.leaves.map(x=>x.path).sort(),[[...u,"library","x"],orphan].sort());
 const t={seconds:1,nanoseconds:0},plan=planAccountPurgeStep({worker:{synthetic:true,authorized:true},request:{uid:"A",operationId:"op"},observation:{account:null,fence:{schemaVersion:1,state:"purging",operationId:"op",createdAt:t,updatedAt:t},inventory:r,external:null}});
 assert.equal(plan.state,"purging");assert.equal(plan.writes.length,2);
});
test("bottom-up leaf batches never include parent until children gone",async()=>{
 const note=[...p,"notes","n"],s=fixture([p,note,personal,[...personal,"wsOperations","op"]]);
 const first=await s.scanner.account("A");assert.equal(first.hasMore,true);assert.equal(first.leaves.length,2);
 for(const l of first.leaves)s.existing.delete(key(l.path));
 const second=await s.scanner.account("A");assert.deepEqual(second.leaves.map(x=>x.path).sort(),[p,personal].sort());assert.equal(second.hasMore,false);
});
test("unknown collection discovered after safe leaf cancels the entire batch",async()=>{
 const s=fixture([[...u,"library","x"],[...p,"notes","n","unexpected","hidden"]]);
 assert.deepEqual(await s.scanner.account("A"),{complete:false,unknownDescendants:true,leaves:[],hasMore:false});
 assert.deepEqual(await s.scanner.scope("A",scope),{complete:false,unknownDescendants:true,paths:[],hasMore:false});
});
test("scope inspection does not include library or another project",async()=>{
 const n=[...p,"wsOperations","op"],s=fixture([n,[...u,"library","x"],[...u,"projects","other","notes","x"]]);
 assert.deepEqual(await s.scanner.scope("A",scope),{complete:true,unknownDescendants:false,paths:[n],hasMore:false});
});
test("limit of fifty still scans all references and detects late unknowns",async()=>{
 const notes=Array.from({length:51},(_,i)=>[...p,"notes",String(i).padStart(2,"0")]),s=fixture(notes);
 let r=await s.scanner.scope("A",scope);assert.equal(r.paths.length,50);assert.equal(r.hasMore,true);
 s.existing.add(key([...p,"zzUnknown","x"]));r=await s.scanner.scope("A",scope);assert.equal(r.complete,false);assert.deepEqual(r.paths,[]);
});
test("scan limits and malformed port results fail rather than return empty",async()=>{
 const s=fixture([[...p,"notes","a"],[...p,"notes","b"]],{maxDocuments:1});
 await assert.rejects(s.scanner.scope("A",scope),e=>e.code==="LIMIT");
 const t=fixture([]);t.port.listCollections=async()=>[["users","B","library"]];
 await assert.rejects(t.scanner.account("A"),e=>e.code==="INVALID");
 const q=fixture([]);q.port.listCollections=async()=>[[...u,"library"]];q.port.listDocuments=async()=>[];
 await assert.rejects(q.scanner.account("A"),e=>e.code==="CONFLICT");
});
test("personal settings cannot conceal nested descendants",async()=>{
 const s=fixture([[...u,"workspace","settings","wsPages","x"]]);
 assert.equal((await s.scanner.account("A")).unknownDescendants,true);
});
