import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {doc,setDoc,updateDoc,getDoc,deleteDoc,serverTimestamp,writeBatch,deleteField} from "firebase/firestore";
import {validatePayload} from "../../../js/workspace/domain/block-schema.js";

if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("../../../firestore.spark.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId:"demo-workspace-spark-session",firestore:{rules}});
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const other=env.authenticatedContext("bob",{email_verified:true}).firestore();
const unverified=env.authenticatedContext("alice",{email_verified:false}).firestore();
const anon=env.unauthenticatedContext().firestore();
const moduleUrl=new URL("../../../js/workspace/application/spark-firestore-adapter.js",import.meta.url);
let source=await readFile(moduleUrl,"utf8");
source=source.replace('"https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js"',JSON.stringify(import.meta.resolve("firebase/firestore")));
source=source.replace(/from "(\.\/[^"]+)"/g,(_,p)=>"from "+JSON.stringify(new URL(p,moduleUrl).href));
assert.doesNotMatch(source,/gstatic/);
const {createSparkFirestoreSession}=await import("data:text/javascript;base64,"+Buffer.from(source).toString("base64"));
const scope={scopeKind:"project",projectId:"p"},path=["users","alice","projects","p"];
const at=(db,...p)=>doc(db,...path,...p);
const user={uid:"alice",emailVerified:true};
const connect=(db=owner,ownerScope=scope,signal=new AbortController().signal)=>createSparkFirestoreSession({db,user,scope:ownerScope,signal,isCurrent:()=>!signal.aborted});
const create={operationId:"create-p",expectedTreeRevision:1,intent:{kind:"create",id:"page-p",title:"Reflexión",parentPageId:null,beforeId:null,templateId:"free",icon:"page",blockIds:[]}};
const insert={operationId:"insert-p",pageId:"page-p",expectedStructureRevision:1,expectedRevisions:[],intent:{kind:"insert",newId:"block-p",type:"paragraph",beforeId:null}};
const save={operationId:"save-p",blockId:"block-p",expectedRevision:1,payload:{content:[{text:"El sentido del ser",marks:[{type:"bold"}]}]}};
async function seed(){
 await env.clearFirestore();
 await assertSucceeds(setDoc(doc(owner,"users","alice"),{displayName:"Alice"}));
 await assertSucceeds(setDoc(at(owner),{title:"Proyecto existente",status:"active"}));
}
async function populated(){
 await seed();const s=connect();await s.activate("activate-p");await s.mutateTree(create);await s.mutateStructure(insert);return s;
}
test("Spark actual Web SDK activates project, creates page, saves rich content and reopens",async()=>{
 await seed();const s=connect();
 await assert.rejects(s.readTree(),e=>e.code==="NOT_ACTIVATED");
 assert.equal((await s.activate("activate-p")).status,"activated");
 assert.equal((await s.activate("activate-p")).status,"replayed");
 assert.equal((await getDoc(at(owner))).data().title,"Proyecto existente");
 assert.equal((await s.mutateTree(create)).status,"confirmed");
 assert.equal((await s.mutateStructure(insert)).status,"confirmed");
 // The repository codec intentionally returns canonical null-prototype maps.
 // Compare with the same canonical representation, retaining strict content,
 // mark, revision and reopen assertions.
 const expected=validatePayload("paragraph",1,save.payload,scope);
 const first=await s.saveBlock(save);assert.equal(first.block.revision,2);assert.deepEqual(first.block.payload,expected);
 s.close();const next=connect();
 assert.deepEqual((await next.readPage("page-p")).blocks[0].payload,expected);
 assert.equal((await next.saveBlock(save)).replayed,true);
 await assert.rejects(next.saveBlock({...save,operationId:"stale-p",payload:{content:[{text:"Obsoleto"}]}}),e=>e.code==="CONFLICT");
 assert.equal((await next.readPage("page-p")).blocks[0].revision,2);
 next.close();
});
test("Spark archive and restore retain immutable checkpoint and deny direct physical deletion",async()=>{
 const s=await populated();await s.saveBlock(save);
 const archive={operationId:"archive-p",pageId:"page-p",expectedStructureRevision:2,expectedRevisions:[{id:"block-p",revision:2}],intent:{kind:"archive",id:"block-p"}};
 assert.equal((await s.mutateStructure(archive)).status,"confirmed");
 const h=await getDoc(at(owner,"wsRevisions","archive-p"));assert.equal(h.data().reason,"archive");assert.deepEqual(h.data().snapshot.payload,save.payload);
 await assertFails(deleteDoc(at(owner,"wsBlocks","block-p")));await assertFails(updateDoc(at(owner,"wsRevisions","archive-p"),{reason:"named"}));
 const restore={...archive,operationId:"restore-p",expectedStructureRevision:3,expectedRevisions:[{id:"block-p",revision:3}],intent:{kind:"restore",id:"block-p"}};
 assert.equal((await s.mutateStructure(restore)).status,"confirmed");assert.equal((await s.readPage("page-p")).blocks[0].status,"active");s.close();
});
test("Spark exact rules deny foreign accounts, unverified users, forged revisions, marker removal and unsupported operations",async()=>{
 const s=await populated();
 for(const db of [other,unverified,anon]){
  await assertFails(getDoc(at(db,"wsPages","page-p")));
  await assertFails(updateDoc(at(db,"wsBlocks","block-p"),{payload:save.payload,revision:2,lastOperationId:"evil",lastOperationKind:"save",updatedAt:serverTimestamp()}));
  await assertFails(updateDoc(at(db),{workspaceSparkVersion:1}));
 }
 for(const patch of [{workspaceSparkVersion:deleteField()},{treeRevision:99},{deleting:true},{workspaceActivationId:"altered"}])await assertFails(updateDoc(at(owner),patch));
 await assertFails(updateDoc(at(owner,"wsBlocks","block-p"),{payload:save.payload,revision:3,lastOperationId:"forged",lastOperationKind:"save",updatedAt:serverTimestamp()}));
 await assertFails(setDoc(at(owner,"unknown","x"),{value:"No"}));
 await assertFails(deleteDoc(at(owner)));
 await assert.rejects(s.mutateTree({...create,intent:{...create.intent,id:"sub",parentPageId:"page-p"}}),e=>e.code==="READ_ONLY");
 await assert.rejects(s.mutateStructure({...insert,intent:{kind:"duplicate",id:"block-p",newId:"copy"}}),e=>e.code==="READ_ONLY");
 await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"workspaceAccountLifecycle","alice"),{state:"purging"}));
 await assertFails(getDoc(at(owner,"wsBlocks","block-p")));
 await assertFails(updateDoc(at(owner,"wsBlocks","block-p"),{payload:save.payload,revision:2,lastOperationId:"fenced",lastOperationKind:"save",updatedAt:serverTimestamp()}));
 s.close();
});
test("Spark personal activation and account retirement never require a service",async()=>{
 await seed();const controller=new AbortController(),s=connect(owner,{scopeKind:"personal"},controller.signal);
 await assert.rejects(s.readTree(),e=>e.code==="NOT_ACTIVATED");
 await s.activate("personal-activate");await s.mutateTree(create);await s.mutateStructure(insert);await s.saveBlock(save);
 controller.abort();await assert.rejects(s.readTree(),e=>e.code==="SESSION_ENDED");
 assert.equal((await getDoc(doc(owner,"users","alice","workspace","personal","wsBlocks","block-p"))).data().revision,2);
});
test("Spark activation refuses existing records and never replaces them",async()=>{
 await seed();await env.withSecurityRulesDisabled(ctx=>setDoc(at(ctx.firestore(),"wsPages","orphan"),{title:"Conservar"}));
 const s=connect();await assert.rejects(s.activate("activate-p"),e=>e.code==="LIMIT");
 assert.equal((await getDoc(at(owner))).data().workspaceSparkVersion,undefined);
 await assertFails(setDoc(at(owner,"wsPages","new"),{title:"No"}));
 assert.equal((await getDoc(at(owner,"wsPages","orphan"))).data().title,"Conservar");s.close();
});
test.after(()=>env.cleanup());
