import test from "node:test";
import assert from "node:assert/strict";
import {planWorkspaceActivation,createSyntheticWorkspaceActivator} from "../js/workspace/application/workspace-activation-plan.js";
const actor={uid:"A",emailVerified:true},scope={scopeKind:"project",projectId:"p"},t={seconds:1,nanoseconds:0};
const inv={complete:true,nonemptyCollections:["notes","works","noteLinks"],hasNestedDescendants:false};
const legacy={title:"Investigación",researchQuestion:"Pregunta",status:"active",description:"Texto",updatedAt:t};
const setup=()=>({actor,request:{scope,operationId:"activate-1"},observation:{account:{displayName:"A"},root:{...legacy},lifecycle:null,inventory:{...inv,nonemptyCollections:[...inv.nonemptyCollections]}}});
const err=(fn,code)=>assert.throws(fn,e=>e.code===code);
test("activation of existing project only patches workspace metadata",()=>{const s=setup(),p=planWorkspaceActivation(s);assert.equal(p.status,"prepared");assert.deepEqual(p.writes,[{method:"update",path:["users","A","projects","p"],fields:{workspaceVersion:1,treeRevision:1,workspaceActivationId:"activate-1"},serverTimestampFields:["updatedAt","workspaceActivatedAt"]}]);assert.equal(p.authorized,false);assert.deepEqual(s.observation.root,legacy);});
test("personal activation creates empty personal root, not project",()=>{const s=setup();s.request.scope={scopeKind:"personal"};s.observation.root=null;s.observation.inventory.nonemptyCollections=[];const p=planWorkspaceActivation(s);assert.deepEqual(p.writes[0].path,["users","A","workspace","personal"]);assert.equal(p.writes[0].method,"create");assert.deepEqual(p.writes[0].fields,{schemaVersion:1,status:"active",treeRevision:1,workspaceActivationId:"activate-1"});});
test("missing legacy project never created implicitly",()=>{const s=setup();s.observation.root=null;err(()=>planWorkspaceActivation(s),"NOT_FOUND");});
test("paused and archived projects cannot be newly activated",()=>{for(const status of ["paused","archived"]){const s=setup();s.observation.root.status=status;err(()=>planWorkspaceActivation(s),"READ_ONLY");}});
test("deleting or purging account and project rejected",()=>{for(const location of ["account","root"])for(const marker of ["deleting","purging"]){const s=setup();s.observation[location][marker]=true;err(()=>planWorkspaceActivation(s),"NOT_FOUND");}});
test("orphan workspace records and unknown collections block activation",()=>{for(const kind of ["wsPages","wsBlocks","wsRevisions","wsOperations","wsFuture","unknown"]){const s=setup();s.observation.inventory.nonemptyCollections.push(kind);err(()=>planWorkspaceActivation(s),"CONFLICT");}});
test("incomplete scan and nested descendants are not accepted",()=>{const s=setup();s.observation.inventory.complete=false;err(()=>planWorkspaceActivation(s),"INVALID");s.observation.inventory.complete=true;s.observation.inventory.hasNestedDescendants=true;err(()=>planWorkspaceActivation(s),"INVALID");});
test("personal orphan records deny creation",()=>{const s=setup();s.request.scope={scopeKind:"personal"};s.observation.root=null;err(()=>planWorkspaceActivation(s),"CONFLICT");});
test("existing activation receipt is recognized without resetting treeRevision",()=>{const s=setup();Object.assign(s.observation.root,{workspaceVersion:1,treeRevision:7,workspaceActivationId:"activate-1",workspaceActivatedAt:t});const p=planWorkspaceActivation(s);assert.equal(p.status,"replayed");assert.equal(p.treeRevision,7);assert.deepEqual(p.writes,[]);s.request.operationId="other";assert.equal(planWorkspaceActivation(s).status,"alreadyActive");});
test("partial or unknown marker never overwritten",()=>{const s=setup();s.observation.root.workspaceVersion=1;s.observation.root.treeRevision=1;err(()=>planWorkspaceActivation(s),"CONFLICT");s.observation.root.workspaceVersion=2;err(()=>planWorkspaceActivation(s),"READ_ONLY");});
test("unverified identity and extra request fields denied",()=>{const s=setup();s.actor={uid:"A",emailVerified:false};err(()=>planWorkspaceActivation(s),"UNAUTHENTICATED");s.actor=actor;s.request.uid="B";err(()=>planWorkspaceActivation(s),"INVALID");});
test("activation plan frozen without modifying input",()=>{const s=setup(),before=JSON.stringify(s),p=planWorkspaceActivation(s);assert.equal(JSON.stringify(s),before);assert.ok(Object.isFrozen(p.writes[0].fields));});
function fixture({lose=false,deny=false}={}){
 const store=new Map([[JSON.stringify(["users","A"]),{displayName:"A"}],[JSON.stringify(["users","A","projects","p"]),{...legacy}]]),events=[];
 const make=(lost=false)=>createSyntheticWorkspaceActivator({synthetic:true,authorize:async(token,s)=>({uid:"A",emailVerified:token==="token",allowed:!deny&&s.projectId==="p"}),runTransaction:async cb=>{
 let writes=[];const result=await cb({get:async path=>{events.push("get");return store.get(JSON.stringify(path))??null;},inspectDescendants:async()=>{events.push("scan");return inv;},stageWrites:async w=>{events.push("stage");writes=w;}});
 for(const w of writes){const key=JSON.stringify(w.path);assert.equal(store.has(key),w.method==="update");store.set(key,{...store.get(key),...w.fields,...Object.fromEntries(w.serverTimestampFields.map(k=>[k,t]))});}
 if(lost)throw Error("lost ack");return result;
 }});
 return {store,events,activator:make(lose),make};
}
test("synthetic activation preserves project fields and reads before stage",async()=>{const s=fixture(),a=await s.activator.activate(setup().request,"token");assert.equal(a.status,"activated");const root=s.store.get(JSON.stringify(["users","A","projects","p"]));assert.equal(root.researchQuestion,legacy.researchQuestion);assert.equal(root.workspaceVersion,1);assert.deepEqual(s.events,["get","get","get","get","scan","stage"]);});
test("lost activation acknowledgement is reconciled by same operation without writes",async()=>{const s=fixture({lose:true});await assert.rejects(s.activator.activate(setup().request,"token"),e=>e.code==="ACK_UNKNOWN");const a=await s.make().activate(setup().request,"token");assert.equal(a.status,"replayed");assert.equal(s.events.filter(x=>x==="stage").length,1);});
test("unauthorized activation does not inspect descendants or write",async()=>{const s=fixture({deny:true});await assert.rejects(s.activator.activate(setup().request,"token"),e=>e.code==="UNAUTHENTICATED");assert.deepEqual(s.events,[]);});

test("completed or ongoing lifecycle fence blocks activation even if root is absent",()=>{const s=setup();s.request.scope={scopeKind:"personal"};s.observation.root=null;s.observation.inventory.nonemptyCollections=[];for(const state of ["purging","completed"]){s.observation.lifecycle={state};err(()=>planWorkspaceActivation(s),"CONFLICT");}});

test("account fence blocks activator before scope scan",async()=>{const s=fixture();s.store.set(JSON.stringify(["workspaceAccountLifecycle","A"]),{state:"purging"});await assert.rejects(s.activator.activate(setup().request,"token"),e=>e.code==="NOT_FOUND");assert.deepEqual(s.events,["get"]);});
