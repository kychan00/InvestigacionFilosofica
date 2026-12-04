import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,getDoc,setDoc,updateDoc,deleteDoc,serverTimestamp,Timestamp,writeBatch} from "firebase/firestore";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId:"demo-workspace-structure-candidate",firestore:{rules}});
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore(),other=env.authenticatedContext("bob",{email_verified:true}).firestore();
const project=["users","alice","projects","p"],personal=["users","alice","workspace","personal"],ts=Timestamp.fromMillis(1000);
const page=(parentPageId=null,status="active")=>({schemaVersion:1,title:"P",parentPageId,rank:1024,status,revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:ts,updatedAt:ts});
const block=(extra={})=>({schemaVersion:1,pageId:"a",rank:1024,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Original"}]},lastOperationId:null,lastOperationKind:null,createdAt:ts,updatedAt:ts,...extra});
const at=(path,db=owner,...parts)=>doc(db,...path,...parts);
function snapshot(b,bid="b"){const {lastOperationId,lastOperationKind,createdAt,updatedAt,...canonical}=b;return {id:bid,...canonical};}
function history(b,op,reason,bid="b"){return {schemaVersion:1,targetType:"block",targetId:bid,pageId:b.pageId,baseRevision:b.revision,targetRevision:b.revision+(reason==="named"?0:1),reason,snapshot:snapshot(b,bid),createdAt:serverTimestamp(),operationId:op,...(reason==="named"?{label:"Primera versión"}:{})};}
async function seed({path=project,root={},pages={a:page()},blocks={b:block()}}={}){
 await env.clearFirestore();await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();await setDoc(at(path,db),{...(path===personal?{schemaVersion:1}:{workspaceVersion:1}),treeRevision:1,status:"active",...root});
  for(const [id,p] of Object.entries(pages))await setDoc(at(path,db,"wsPages",id),p);
  for(const [id,b] of Object.entries(blocks))await setDoc(at(path,db,"wsBlocks",id),b);
 });
}
function transition({path=project,db=owner,old=block(),op="archive-1",pageRevision=1,bid="b",skip=[],blockPatch={},pagePatch={},historyPatch={}}={}){
 const batch=writeBatch(db),reason=old.status==="active"?"archive":"restore";
 if(!skip.includes("block"))batch.update(at(path,db,"wsBlocks",bid),{status:reason==="archive"?"trashed":"active",revision:old.revision+1,lastOperationId:op,lastOperationKind:"structure",updatedAt:serverTimestamp(),...blockPatch});
 if(!skip.includes("page"))batch.update(at(path,db,"wsPages",old.pageId),{structureRevision:pageRevision+1,lastStructureOperationId:op,lastStructureBlockId:bid,updatedAt:serverTimestamp(),...pagePatch});
 if(!skip.includes("history"))batch.set(at(path,db,"wsRevisions",op),{...history(old,op,reason,bid),...historyPatch});
 return batch.commit();
}
async function unchanged(path=project){assert.equal((await getDoc(at(path,owner,"wsBlocks","b"))).data().status,"active");assert.equal((await getDoc(at(path,owner,"wsPages","a"))).data().structureRevision,1);}
test("named checkpoint captures exact block without changing revision; immutable thereafter",async()=>{
 await seed();const h=at(project,owner,"wsRevisions","named-1");
 await assertSucceeds(setDoc(h,history(block(),"named-1","named")));
 assert.equal((await getDoc(h)).data().snapshot.payload.content[0].text,"Original");
 await unchanged();await assertFails(updateDoc(h,{label:"Otra"}));await assertFails(deleteDoc(h));
});
test("named checkpoint cannot forge snapshot, target, revision, timestamp or operation ID",async()=>{
 await seed();const h=at(project,owner,"wsRevisions","named-1"),data=history(block(),"named-1","named");
 for(const patch of [{snapshot:{...data.snapshot,payload:{content:[]}}},{targetId:"missing"},{baseRevision:2},{targetRevision:2},{createdAt:ts},{operationId:"other"},{label:" "},{extra:true}])await assertFails(setDoc(h,{...data,...patch}));
 await assertFails(setDoc(at(project,other,"wsRevisions","named-1"),data));
});
test("named checkpoint follows eight-level chain, denies archived or missing ancestor",async()=>{
 const pages=Object.fromEntries(Array.from({length:8},(_,i)=>["p"+i,page(i?"p"+(i-1):null)])),b=block({pageId:"p7"});
 await seed({pages,blocks:{b}});await assertSucceeds(setDoc(at(project,owner,"wsRevisions","named-1"),history(b,"named-1","named")));
 await seed({pages:{...pages,p0:page(null,"trashed")},blocks:{b}});await assertFails(setDoc(at(project,owner,"wsRevisions","named-1"),history(b,"named-1","named")));
});
test("archive and restore preserve identity rank payload and prior versions atomically",async()=>{
 await seed();await assertSucceeds(transition());const b=(await getDoc(at(project,owner,"wsBlocks","b"))).data();
 assert.equal(b.status,"trashed");assert.equal(b.revision,2);assert.deepEqual(b.payload,block().payload);
 assert.equal((await getDoc(at(project,owner,"wsRevisions","archive-1"))).data().snapshot.status,"active");
 await assertSucceeds(transition({old:b,op:"restore-1",pageRevision:2}));
 const restored=(await getDoc(at(project,owner,"wsBlocks","b"))).data(),p=(await getDoc(at(project,owner,"wsPages","a"))).data();
 assert.equal(restored.status,"active");assert.equal(restored.revision,3);assert.equal(restored.rank,1024);
 assert.equal(p.structureRevision,3);assert.equal(p.revision,1);assert.equal(p.lastStructureOperationId,"restore-1");
 assert.equal((await getDoc(at(project,owner,"wsRevisions","restore-1"))).data().snapshot.status,"trashed");
});
test("each missing member of archive triple denies entire commit",async()=>{
 for(const part of ["block","page","history"]){await seed();await assertFails(transition({skip:[part]}));await unchanged();assert.equal((await getDoc(at(project,owner,"wsRevisions","archive-1"))).exists(),false);}
});
test("standalone page counter or destructive history cannot be advanced",async()=>{
 await seed();await assertFails(transition({skip:["block","history"]}));await assertFails(transition({skip:["block","page"]}));await unchanged();
});
test("mismatched page counter, operation marker and forged history rejected",async()=>{
 await seed();
 for(const patch of [{structureRevision:3},{lastStructureOperationId:"other"},{lastStructureBlockId:"other"},{title:"Forged"}])await assertFails(transition({pagePatch:patch}));
 for(const patch of [{targetRevision:3},{snapshot:{...snapshot(block()),rank:1}},{reason:"restore"},{operationId:"other"}])await assertFails(transition({historyPatch:patch}));await unchanged();
});
test("archive cannot smuggle rank payload type page or version changes",async()=>{
 await seed();
 for(const patch of [{rank:1},{payload:{content:[]}},{type:"heading"},{pageId:"other"},{typeVersion:2},{revision:3},{lastOperationKind:"save"}])await assertFails(transition({blockPatch:patch}));await unchanged();
});
test("checkpoint ID cannot be reused or overwritten",async()=>{
 await seed();await assertSucceeds(setDoc(at(project,owner,"wsRevisions","archive-1"),history(block(),"archive-1","named")));
 await assertFails(transition());await unchanged();
});
test("root-level restriction denies nested block transition; archived scope denies all writes",async()=>{
 const b=block({pageId:"child"});
 await seed({pages:{a:page(),child:page("a")},blocks:{b}});await assertFails(transition({old:b}));
 await seed({root:{status:"archived"}});await assertFails(transition());await assertFails(setDoc(at(project,owner,"wsRevisions","named-1"),history(block(),"named-1","named")));
});
test("unknown block version cannot be archived with this candidate",async()=>{
 const b=block({typeVersion:2});await seed({blocks:{b}});await assertFails(transition({old:b}));
});
test("one root-level page marker cannot authorize two block changes",async()=>{
 await seed({blocks:{b:block(),c:block()}});
 const batch=writeBatch(owner);
 for(const bid of ["b","c"]){batch.update(at(project,owner,"wsBlocks",bid),{status:"trashed",revision:2,lastOperationId:"archive-"+bid,lastOperationKind:"structure",updatedAt:serverTimestamp()});batch.set(at(project,owner,"wsRevisions","archive-"+bid),history(block(),"archive-"+bid,"archive",bid));}
 batch.update(at(project,owner,"wsPages","a"),{structureRevision:2,lastStructureOperationId:"archive-b",lastStructureBlockId:"b",updatedAt:serverTimestamp()});
 await assertFails(batch.commit());await unchanged();
});
test("personal scope uses same triple and other account cannot mutate",async()=>{
 await seed({path:personal});await assertFails(transition({path:personal,db:other}));await assertSucceeds(transition({path:personal}));assert.equal((await getDoc(at(personal,owner,"wsBlocks","b"))).data().status,"trashed");
});
test.after(async()=>env.cleanup());
