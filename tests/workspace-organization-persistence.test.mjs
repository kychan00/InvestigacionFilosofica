import test from "node:test";
import assert from "node:assert/strict";
import {readPersistedOrganization,planPersistedOrganizationMutation,organizationPath,planImportedOrganizationBaseline} from "../js/workspace/application/organization-persistence.js";
import {isAccountPurgeDescendantPath} from "../js/workspace/application/workspace-account-purge-plan.js";
import {planWorkspacePurgeStep} from "../js/workspace/application/workspace-lifecycle-plan.js";
const actor={uid:"alice",emailVerified:true},scope={scopeKind:"project",projectId:"p"},request={scope,expectedActivationId:"activation"},t={seconds:1,nanoseconds:0};
const setup=()=>({account:{},accountFence:null,scopeFence:null,root:{workspaceVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activation"},complete:true,records:[]});
const read=o=>readPersistedOrganization({actor,request,observation:o});
const edit=(o,command,operationId="op"+command.expectedRevision)=>planPersistedOrganizationMutation({actor,request:{...request,operationId,command},observation:o});
const task={kind:"createTask",expectedRevision:0,id:"t",title:"Lectura",detail:null,dueOn:"2028-02-29"};
const reflection={kind:"addReflection",expectedRevision:1,body:"  Reflexión\nsegunda línea  ",day:null};
const revise=(row,expectedRevision,patch)=>({kind:"reviseTask",expectedRevision,id:row.id,expectedTaskRevision:row.revision,data:{...row.data,...patch}});
function apply(o,plan){for(const w of plan.writes){const collection=w.path.at(-2),id=w.path.at(-1),data=structuredClone({...w.fields,...Object.fromEntries(w.serverTimestampFields.map(k=>[k,t]))}),i=o.records.findIndex(r=>r.collection===collection&&r.id===id);assert.equal(i===-1,w.method==="create");if(i<0)o.records.push({collection,id,data});else o.records[i]={collection,id,data};}}
function populated(){const o=setup();apply(o,edit(o,task));apply(o,edit(o,reflection));return o;}
test("task and reflection rehydrate in order with exact text and optional civil date",()=>{
 const o=setup();assert.equal(read(o).state.revision,0);const first=edit(o,task);assert.equal(first.writes.length,4);apply(o,first);
 apply(o,edit(o,reflection));const state=read(o).state;assert.equal(state.revision,2);assert.equal(state.tasks[0].data.dueOn,"2028-02-29");assert.equal(state.journal[1].body,reflection.body);assert.equal(state.journal[1].day,null);assert.equal(state.journal[0].kind,"technical");
});
test("metadata-only change does not add journal entry; status transition is atomic",()=>{
 const o=populated();apply(o,edit(o,revise(read(o).state.tasks[0],2,{title:"Otra lectura"})));
 assert.equal(read(o).state.journal.length,2);const plan=edit(o,revise(read(o).state.tasks[0],3,{status:"done"}));assert.equal(plan.writes.length,4);apply(o,plan);
 const s=read(o).state;assert.equal(s.tasks[0].revision,3);assert.equal(s.journal[2].event,"taskStatusChanged");assert.equal(s.journal[2].taskRevision,3);assert.equal(Object.hasOwn(s.journal[2],"body"),false);
});
test("CAS and no-op keep journal unchanged, historical replay reports current revision separately",()=>{
 const o=populated();const replay=edit(o,task);assert.equal(replay.replayed,true);assert.equal(replay.revision,1);assert.equal(replay.currentRevision,2);
 assert.throws(()=>edit(o,{...task,title:"Otro"}),{code:"CONFLICT"});assert.throws(()=>edit(o,reflection,"stale"),{code:"CONFLICT"});
 assert.deepEqual(edit(o,revise(read(o).state.tasks[0],2,{})).writes,[]);
});
test("materialized state, operation continuity and physical identities must agree",()=>{
 for(const change of [o=>o.records.pop(),o=>o.records.find(r=>r.collection==="wsTasks").data.row.data.title="Alterada",o=>o.records.find(r=>r.collection==="wsJournal").id="j999",o=>o.records.find(r=>r.id==="op-op1").data.command.body="Alterada",o=>o.records.push({...o.records[0]})]){
  const o=populated();change(o);assert.throws(()=>read(o),{code:"INVALID"});
 }
});
test("account/scope fences and inactive roots deny writes; personal paths forbidden",()=>{
 for(const key of ["accountFence","scopeFence"]){const o=setup();o[key]={};assert.throws(()=>read(o),{code:"NOT_FOUND"});assert.throws(()=>edit(o,task),{code:"NOT_FOUND"});}
 const o=populated();o.root.status="archived";assert.equal(read(o).writable,false);assert.throws(()=>edit(o,revise(read(o).state.tasks[0],2,{status:"done"})),{code:"READ_ONLY"});
 assert.throws(()=>organizationPath("alice",{scopeKind:"personal"},"wsTasks","t"),{code:"INVALID"});
});
test("all organization documents are in project/account purge inventory, not personal",()=>{
 const paths=["wsOrganization","wsTasks","wsJournal"].map(c=>organizationPath("alice",scope,c,"x"));
 for(const p of paths){assert.equal(isAccountPurgeDescendantPath(p,"alice"),true);assert.equal(isAccountPurgeDescendantPath(p,"bob"),false);assert.equal(isAccountPurgeDescendantPath(["users","alice","workspace","personal",p.at(-2),"x"],"alice"),false);}
 const job={schemaVersion:1,state:"purging",operationId:"purge",activationId:"activation",deletedCount:0,createdAt:t,updatedAt:t};
 const plan=planWorkspacePurgeStep({actor,request:{scope,operationId:"purge",activationId:"activation"},observation:{root:{...setup().root,purging:true,purgeOperationId:"purge"},job,accountFence:null,inventory:{complete:true,paths,unknownDescendants:false,hasMore:false}}});
 assert.equal(plan.deletedCount,3);assert.equal(plan.writes.length,4);
});

const importedState={schemaVersion:1,revision:3,tasks:[{id:"imported-task",revision:2,data:{title:"Título revisado",detail:null,dueOn:null,status:"open"}}],
 journal:[{sequence:1,kind:"technical",event:"taskCreated",taskId:"imported-task",from:null,to:"open",taskRevision:1},{sequence:2,kind:"reflection",body:"Reflexión original",day:null}]};
const baselinePlan=(state=importedState)=>planImportedOrganizationBaseline({actor,request,state});
function imported(){const o=setup();apply(o,baselinePlan());return o;}
test("imported baseline preserves edited tasks and journal without creating prior receipts",()=>{
 const plan=baselinePlan(),o=setup();assert.equal(plan.authorized,false);assert.equal(plan.writes.length,7);
 assert.ok(plan.writes.every(w=>w.method==="create"&&!w.path.at(-1).startsWith("op-")));
 apply(o,plan);assert.deepEqual(read(o).state,importedState);
 assert.deepEqual(baselinePlan({schemaVersion:1,revision:0,tasks:[],journal:[]}).writes,[]);
});
test("genuine mutations continue from imported baseline and reconcile only new receipts",()=>{
 const o=imported(),cmd=revise(read(o).state.tasks[0],3,{status:"done"});
 const plan=edit(o,cmd,"new-operation");apply(o,plan);
 const state=read(o).state;assert.equal(state.revision,4);assert.equal(state.tasks[0].revision,3);assert.equal(state.journal[2].taskRevision,3);
 assert.equal(o.records.find(r=>r.id==="head").data.baselineRevision,3);
 assert.equal(edit(o,cmd,"new-operation").replayed,true);
 assert.throws(()=>edit(o,{...reflection,expectedRevision:1},"old-receipt"),{code:"CONFLICT"});
});
test("missing baseline, wrong activation and pre-baseline receipt fail closed",()=>{
 for(const change of [o=>o.records.splice(o.records.findIndex(r=>r.id==="base-j2"),1),
  o=>o.records.find(r=>r.id==="base-task-imported-task").data.activationId="wrong",
  o=>{const old=populated().records.find(r=>r.id==="op-op0");o.records.push(old);},
  o=>delete o.records.find(r=>r.id==="head").data.baselineRevision]){
  const o=imported();change(o);assert.throws(()=>read(o),{code:"INVALID"});
 }
});
test("import baseline respects existing document cap and revision validation",()=>{
 assert.throws(()=>baselinePlan({...importedState,revision:4}),{code:"INVALID"});
 const tasks=Array.from({length:400},(_,i)=>({id:"t"+i,revision:1,data:{title:"Tarea",detail:null,dueOn:null,status:"open"}}));
 const journal=[...tasks.map((r,i)=>({sequence:i+1,kind:"technical",event:"taskCreated",taskId:r.id,from:null,to:"open",taskRevision:1})),
 ...Array.from({length:600},(_,i)=>({sequence:401+i,kind:"reflection",body:"R",day:null}))];
 assert.throws(()=>baselinePlan({schemaVersion:1,revision:1000,tasks,journal}),{code:"LIMIT"});
});
