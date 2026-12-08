import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails} from "@firebase/rules-unit-testing";
import {doc,setDoc,getDoc,Timestamp} from "firebase/firestore";
import {createTrustedEmulator} from "./workspace-trusted-emulator.mjs";
import {Firestore,FieldValue,Timestamp as AdminTimestamp} from "firebase-admin/firestore";
import {createWorkspaceAdminService} from "../../../server/workspace/workspace-admin-service.mjs";
import {createWorkspaceMutationCoordinator} from "../../../js/workspace/application/workspace-mutation-coordinator.js";
const projectId="demo-workspace-trusted-sdk",rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const trusted=createTrustedEmulator(projectId);
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore(),scope={scopeKind:"project",projectId:"p"},path=["users","alice","projects","p"],t=Timestamp.fromMillis(1000);
const ref=(...p)=>doc(owner,...path,...p);
const read=async(...p)=>(await getDoc(ref(...p))).data();
const page=(parentPageId=null)=>({schemaVersion:1,title:"P",parentPageId,rank:1024,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:t,updatedAt:t});
const b=(text,rank)=>({schemaVersion:1,pageId:"a",rank,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[{text}]},lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t});
async function seed(){await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();for(const [p,data] of [[path,{workspaceVersion:1,status:"active",treeRevision:1,title:"Legacy"}],[[...path,"wsPages","a"],page()],[[...path,"wsBlocks","x"],b("Alpha",1024)],[[...path,"wsBlocks","y"],b("Beta",2048)]])await setDoc(doc(db,...p),data);});}
const save=(operationId,text)=>({operationId,pageId:"a",blockId:"x",expectedRevision:1,payload:{content:[{text}]}});
const join={operationId:"join",pageId:"a",expectedStructureRevision:1,expectedRevisions:[{id:"x",revision:1},{id:"y",revision:1}],intent:{kind:"join",id:"x",followingId:"y"}};
test("trusted SDK refuses non-demo targets and fixture credentials",async()=>{assert.throws(()=>createTrustedEmulator("production-project"));await seed();await assert.rejects(trusted.execute("save",scope,save("s","X"),"other"));assert.equal((await read("wsBlocks","x")).revision,1);});
test("real transaction creates complete protocol and receipt, client cannot forge receipt",async()=>{await seed();const op={operationId:"template",expectedTreeRevision:1,intent:{kind:"create",id:"protocol",title:"Protocolo",parentPageId:"a",beforeId:null,templateId:"protocol",icon:"page",blockIds:Array.from({length:7},(_,i)=>"h"+i)}};const a=await trusted.execute("template",scope,op);assert.equal(a.writeCount,9);const p=await read("wsPages","protocol");assert.equal(p.outline.length,7);for(let i=0;i<7;i++)assert.equal((await read("wsBlocks","h"+i)).payload.content[0].text,p.outline[i]);await assertFails(getDoc(ref("wsOperations","template")));await assertFails(setDoc(ref("wsOperations","fake"),{schemaVersion:1}));assert.equal((await trusted.reconcile("template",scope,op)).status,"committed");});
test("real concurrent save CAS commits one value and one receipt",async()=>{await seed();const commands=[save("s1","Uno"),save("s2","Dos")];const results=await Promise.allSettled(commands.map(op=>trusted.execute("save",scope,op)));assert.equal(results.filter(x=>x.status==="fulfilled").length,1);assert.equal((await read("wsBlocks","x")).revision,2);const receipts=await Promise.all(commands.map(op=>trusted.reconcile("save",scope,op)));assert.equal(receipts.filter(x=>x.status==="committed").length,1);});
test("real join, restore and reconstruction of executor use durable receipt",async()=>{await seed();const result=await trusted.execute("complex",scope,join);assert.equal(result.structureRevision,2);assert.equal((await read("wsBlocks","y")).status,"trashed");const next=createTrustedEmulator(projectId);try{assert.equal((await next.reconcile("complex",scope,join)).status,"committed");assert.equal((await next.execute("complex",scope,join)).replayed,true);}finally{await next.close();}});
test("global fence prevents trusted writes and reconciliation",async()=>{await seed();await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"workspaceAccountLifecycle","alice"),{state:"purging"}));await assert.rejects(trusted.execute("save",scope,save("s","X")));await assert.rejects(trusted.reconcile("save",scope,save("s","X")));assert.equal((await read("wsBlocks","x")).revision,1);});
const connect=()=>trusted.connect(scope,"verified-alice-fixture");
test("repository reads confirmed tree, page and history in real emulator transactions",async()=>{await seed();const s=connect();try{const tree=await s.readTree(),p=await s.readPage("a");assert.equal(tree.treeRevision,1);assert.equal(p.writable,true);assert.equal(p.synthetic,false);assert.deepEqual(p.blocks.map(b=>[b.id,b.revision,b.updatedAt]),[["x",1,1000],["y",1,1000]]);assert.deepEqual(await s.listCheckpoints("a"),[]);}finally{s.close();}});
test("existing editor save controller persists content and reloads from independent SDK instance",async()=>{await seed();let id=0;const s=connect(),c=createWorkspaceMutationCoordinator({session:s,scope,allocateOperationId:()=>"editor-"+(++id)});const {controller}=await c.openPage("a");controller.stage("x",{content:[{text:"Reflexión filosófica"}]});assert.equal(await controller.flush("x"),true);assert.equal(controller.status().pending,0);assert.equal(c.close(),true);const other=createTrustedEmulator(projectId);try{const next=other.connect(scope,"verified-alice-fixture");assert.equal((await next.readPage("a")).blocks[0].payload.content[0].text,"Reflexión filosófica");next.close();}finally{await other.close();}});
test("two real repository controllers preserve losing draft after CAS conflict",async()=>{await seed();const a=createWorkspaceMutationCoordinator({session:connect(),scope,allocateOperationId:()=>"editor-a"}),b=createWorkspaceMutationCoordinator({session:connect(),scope,allocateOperationId:()=>"editor-b"});const x=(await a.openPage("a")).controller,y=(await b.openPage("a")).controller;x.stage("x",{content:[{text:"Primero"}]});y.stage("x",{content:[{text:"Segundo"}]});assert.equal(await x.flush("x"),true);assert.equal(await y.flush("x"),false);assert.equal(y.comparison("x").state,"conflict");assert.equal(y.comparison("x").draft.content[0].text,"Segundo");assert.equal((await read("wsBlocks","x")).payload.content[0].text,"Primero");assert.equal(b.close(),false);y.resolveConflict("x",{remote:(await connect().readPage("a")).blocks[0],choice:"useRemote"});assert.equal(b.close(),true);assert.equal(a.close(),true);});
test("named checkpoint and history restore expose confirmed records to coordinator",async()=>{await seed();const s=connect(),c=createWorkspaceMutationCoordinator({session:s,scope,allocateOperationId:()=>"unused"});const named=await c.mutate("createCheckpoint",{operationId:"named",pageId:"a",blockId:"x",expectedRevision:1,label:"Original"});assert.equal(named.checkpoint.snapshot.payload.content[0].text,"Alpha");await s.saveBlock({operationId:"edit",blockId:"x",expectedRevision:1,payload:{content:[{text:"Changed"}]}});const restored=await c.mutate("restoreCheckpoint",{operationId:"restore",pageId:"a",blockId:"x",expectedRevision:2,checkpointId:named.checkpoint.id});assert.equal(restored.block.revision,3);assert.equal(restored.block.payload.content[0].text,"Alpha");assert.equal((await s.listCheckpoints("a")).length,2);assert.equal(c.close(),true);});
test("historical save receipt cannot masquerade as a later block revision",async()=>{await seed();const s=connect(),op={operationId:"s1",blockId:"x",expectedRevision:1,payload:{content:[{text:"A"}]}};await s.saveBlock(op);assert.equal((await s.saveBlock(op)).replayed,true);await s.saveBlock({operationId:"s2",blockId:"x",expectedRevision:2,payload:{content:[{text:"B"}]}});await assert.rejects(s.saveBlock(op),e=>e.code==="ACK_UNKNOWN");assert.equal((await s.readPage("a")).blocks[0].revision,3);s.close();});
test("archived scope readable but editor cannot open; closed and fenced sessions deny reads",async()=>{await seed();const s=connect();await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),...path),{status:"archived"},{merge:true}));assert.equal((await s.readPage("a")).writable,false);const c=createWorkspaceMutationCoordinator({session:s,scope,allocateOperationId:()=>"unused"});await assert.rejects(c.openPage("a"),e=>e.code==="READ_ONLY");assert.equal(c.close(),true);await assert.rejects(s.readTree(),e=>e.code==="SESSION_ENDED");const next=connect();await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"workspaceAccountLifecycle","alice"),{state:"purging"}));await assert.rejects(next.readTree(),e=>e.code==="NOT_FOUND");next.close();});
const treeOp=(operationId,expectedTreeRevision,intent)=>({operationId,expectedTreeRevision,intent});
const struct=(operationId,p,intent)=>({operationId,pageId:p.page.id,expectedStructureRevision:p.structureRevision,expectedRevisions:p.blocks.map(b=>({id:b.id,revision:b.revision})),intent});
test("coordinator creates subpage, renames, customizes, archives and restores with exact page acks",async()=>{
 await seed();const s=connect(),c=createWorkspaceMutationCoordinator({session:s,scope,allocateOperationId:()=>"unused"});
 const create=treeOp("create",1,{kind:"create",id:"child",title:"Child",parentPageId:"a",beforeId:null,templateId:"free",icon:"page",blockIds:[]});
 let a=await c.mutate("mutateTree",create);assert.deepEqual(a.pages.map(p=>p.id),["child"]);assert.equal(a.treeRevision,2);
 for(const [i,intent] of [{kind:"rename",id:"child",title:"Renamed"},{kind:"favorite",id:"child",favorite:true},{kind:"icon",id:"child",icon:"book"},{kind:"archive",id:"child"},{kind:"restore",id:"child"}].entries()){
  a=await c.mutate("mutateTree",treeOp("meta-"+i,i+2,intent));assert.equal(a.pages.length,1);assert.equal(a.treeRevision,i+3);
 }
 const child=(await s.readPage("child")).page;assert.equal(child.title,"Renamed");assert.equal(child.favorite,true);assert.equal(child.status,"active");assert.equal(c.close(),true);
});
test("template and page movement hydrate exactly written pages and blocks",async()=>{await seed();const s=connect();const a=await s.mutateTree(treeOp("template",1,{kind:"create",id:"p2",title:"Protocol",parentPageId:null,beforeId:null,templateId:"protocol",icon:"page",blockIds:Array.from({length:7},(_,i)=>"h"+i)}));assert.equal(a.pages.length,1);assert.equal(a.blocks.length,7);const b=await s.mutateTree(treeOp("move",2,{kind:"move",id:"p2",parentPageId:"a",beforeId:null}));assert.equal(b.pages[0].parentPageId,"a");assert.equal(b.blocks.length,0);s.close();});
test("coordinator inserts, archives, restores and moves blocks using full vector and history",async()=>{await seed();const s=connect(),c=createWorkspaceMutationCoordinator({session:s,scope,allocateOperationId:()=>"unused"});for(const [i,intent] of [{kind:"insert",newId:"new",type:"heading",beforeId:"y"},{kind:"archive",id:"x"},{kind:"restore",id:"x"},{kind:"move",id:"y",beforeId:"x"}].entries()){const p=await s.readPage("a"),a=await c.mutate("mutateStructure",struct("structure-"+i,p,intent));assert.equal(a.structureRevision,i+2);assert.ok(a.blocks.length);}
 const p=await s.readPage("a");assert.equal(p.blocks.find(b=>b.id==="x").status,"active");assert.equal(p.blocks.filter(b=>b.status==="active")[0].id,"y");assert.equal((await s.listCheckpoints("a")).length,2);assert.equal(c.close(),true);});
test("exact structural ack replay and later revision rejection",async()=>{await seed();const s=connect();const a=await s.mutateStructure(join);assert.deepEqual(a.blocks.map(b=>b.id).sort(),["x","y"]);assert.equal((await s.mutateStructure(join)).replayed,true);await s.saveBlock({operationId:"later",blockId:"x",expectedRevision:2,payload:{content:[{text:"Later"}]}});await assert.rejects(s.mutateStructure(join),e=>e.code==="ACK_UNKNOWN");assert.equal((await s.readPage("a")).blocks.find(b=>b.id==="x").revision,3);s.close();});
test("tree no-op and obsolete replay do not misreport current page",async()=>{await seed();const s=connect();const op=treeOp("rename",1,{kind:"rename",id:"a",title:"New"});await s.mutateTree(op);assert.equal((await s.mutateTree(op)).replayed,true);const no=await s.mutateTree(treeOp("no",2,{kind:"rename",id:"a",title:"New"}));assert.deepEqual(no.pages,[]);assert.equal(no.treeRevision,2);await s.mutateTree(treeOp("later",2,{kind:"rename",id:"a",title:"Later"}));await assert.rejects(s.mutateTree(op),e=>e.code==="ACK_UNKNOWN");s.close();});
test("dirty editor blocks structural operation before writes; invalid vector denied",async()=>{await seed();assert.throws(()=>trusted.connect(scope,"other"));const s=connect(),c=createWorkspaceMutationCoordinator({session:s,scope,allocateOperationId:()=>"edit"});const {controller}=await c.openPage("a");controller.stage("x",{content:[{text:"Draft"}]});await assert.rejects(c.mutate("mutateStructure",join),e=>e.code==="PENDING_DRAFT");assert.equal((await s.readPage("a")).structureRevision,1);assert.equal(await controller.flush("x"),true);await assert.rejects(c.mutate("mutateStructure",join),e=>e.code==="CONFLICT");assert.equal(c.close(),true);});
test("reappeared project cannot be read or mutated by trusted port while scope tombstone survives",async()=>{
 await seed();await trusted.execute("save",scope,save("first","Confirmed"));
 const s=connect();
 try{
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"users","alice","workspaceLifecycle","project-p"),{state:"completed"}));
  await assert.rejects(s.readTree(),e=>e.code==="NOT_FOUND");
  await assert.rejects(s.readPage("a"),e=>e.code==="NOT_FOUND");
  await assert.rejects(trusted.execute("save",scope,save("first","Confirmed")),e=>e.code==="NOT_FOUND");
  await assert.rejects(trusted.reconcile("save",scope,save("first","Confirmed")),e=>e.code==="NOT_FOUND");
  await env.withSecurityRulesDisabled(async ctx=>{const db=ctx.firestore();assert.equal((await getDoc(atForCheck(db))).data().revision,2);});
 }finally{s.close();}
 function atForCheck(db){return doc(db,...path,"wsBlocks","x");}
});
test.after(async()=>{await trusted.close();await env.cleanup();});

test("service composition uses verified owner, real transactions, receipts and external admission",async()=>{
 await seed();
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/);
 const admin=new Firestore({projectId,host,ssl:false}),releaseId="qa-release",rulesDigest="a".repeat(64);
 const control=admin.doc("workspaceServiceControl/release"),root=admin.doc(path.join("/"));
 const clock=1700000000000,sec=clock/1000;
 const claims=uid=>({uid,sub:uid,aud:projectId,iss:"https://securetoken.google.com/"+projectId,email_verified:true,auth_time:sec-30,iat:sec-10,exp:sec+300,firebase:{}});
 const token="Bearer aaa.bbb.ccc",other="Bearer xxx.yyy.zzz";
 let verifies=0;
 const service=createWorkspaceAdminService({enabled:true,projectId,releaseId,rulesDigest,db:admin,FieldValue,Timestamp:AdminTimestamp,now:()=>clock,verifyIdToken:async(value,revoked)=>{assert.equal(revoked,true);verifies++;if(value==="aaa.bbb.ccc")return claims("alice");if(value==="xxx.yyy.zzz")return claims("bob");throw Error("Invalid");}});
 const call=(method,args=[],credential=token,extra={})=>service.dispatch(credential,JSON.stringify({scope,method,args,...extra}));
 try{
  await admin.doc("users/alice").set({displayName:"Fixture"});
  await root.update({workspaceActivationId:"activation"});
  await assert.rejects(call("readTree"),e=>e.code==="READ_ONLY");
  await control.set({enabled:true,releaseId,rulesDigest});
  await assertFails(setDoc(doc(owner,"workspaceServiceControl","release"),{enabled:true,releaseId,rulesDigest}));
  await assert.rejects(call("readTree",[],other),e=>e.code==="NOT_FOUND");
  await assert.rejects(call("readTree",[],token,{uid:"bob"}),e=>e.code==="INVALID");
  assert.equal((await call("readTree")).emulatorOnly,false);
  const op={operationId:"service-save",blockId:"x",expectedRevision:1,payload:{content:[{text:"Reflexión persistente"}]}};
  assert.equal((await call("saveBlock",[op])).status,"confirmed");
  assert.equal((await call("saveBlock",[op])).replayed,true);
  assert.equal((await call("readPage",["a"])).blocks[0].payload.content[0].text,"Reflexión persistente");
  await control.update({enabled:false});
  await assert.rejects(call("saveBlock",[{...op,operationId:"closed",expectedRevision:2}]),e=>e.code==="READ_ONLY");
  assert.equal((await read("wsBlocks","x")).revision,2);
  assert.ok(verifies>=6);
 }finally{await admin.terminate();}
});

test("service activates an existing project, creates a page and persists an editor block across connections",async()=>{
 await seed();
 const host=process.env.FIRESTORE_EMULATOR_HOST||"";
 assert.match(host,/^(127\.0\.0\.1|localhost):\d+$/);
 const admin=new Firestore({projectId,host,ssl:false}),releaseId="qa-writing",rulesDigest="b".repeat(64);
 const scope={scopeKind:"project",projectId:"q"},root=admin.doc("users/alice/projects/q"),clock=1700000000000,sec=clock/1000;
 const config={enabled:true,projectId,releaseId,rulesDigest,db:admin,FieldValue,Timestamp:AdminTimestamp,now:()=>clock,verifyIdToken:async()=>({uid:"alice",sub:"alice",aud:projectId,iss:"https://securetoken.google.com/"+projectId,email_verified:true,auth_time:sec-10,iat:sec-5,exp:sec+300,firebase:{}})};
 const call=(service,method,args=[])=>service.dispatch("Bearer aaa.bbb.ccc",JSON.stringify({scope,method,args}));
 try{
  await admin.doc("users/alice").set({displayName:"Fixture"});
  await root.set({title:"Investigación existente",status:"active"});
  await admin.doc("workspaceServiceControl/release").set({enabled:true,releaseId,rulesDigest});
  const service=createWorkspaceAdminService(config);
  await assert.rejects(call(service,"readTree"),e=>e.code==="NOT_ACTIVATED");
  assert.equal((await call(service,"activate",["activate-q"])).status,"activated");
  assert.equal((await call(service,"activate",["activate-q"])).status,"replayed");
  assert.equal((await root.get()).data().title,"Investigación existente");
  const create={operationId:"create-q",expectedTreeRevision:1,intent:{kind:"create",id:"page-q",title:"Reflexión",parentPageId:null,beforeId:null,templateId:"free",icon:"page",blockIds:[]}};
  assert.equal((await call(service,"mutateTree",[create])).status,"confirmed");
  const empty=await call(service,"readPage",["page-q"]);
  assert.deepEqual(empty.blocks,[]);
  const insert={operationId:"insert-q",pageId:"page-q",expectedStructureRevision:empty.structureRevision,expectedRevisions:[],intent:{kind:"insert",newId:"block-q",type:"paragraph",beforeId:null}};
  assert.equal((await call(service,"mutateStructure",[insert])).status,"confirmed");
  const op={operationId:"save-q",blockId:"block-q",expectedRevision:1,payload:{content:[{text:"El sentido del ser"}]}};
  assert.equal((await call(service,"saveBlock",[op])).status,"confirmed");
  const other=new Firestore({projectId,host,ssl:false});
  try{const reopened=await call(createWorkspaceAdminService({...config,db:other}),"readPage",["page-q"]);assert.equal(reopened.blocks[0].payload.content[0].text,"El sentido del ser");assert.equal(reopened.blocks[0].revision,2);}
  finally{await other.terminate();}
 }finally{await admin.terminate();}
});
