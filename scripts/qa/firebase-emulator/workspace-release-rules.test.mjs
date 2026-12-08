import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertFails,assertSucceeds} from "@firebase/rules-unit-testing";
import {doc,setDoc,getDoc,updateDoc,deleteDoc} from "firebase/firestore";
import {Firestore,FieldValue,Timestamp} from "firebase-admin/firestore";
import {createWorkspaceAdminService} from "../../../server/workspace/workspace-admin-service.mjs";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("../../../server/workspace/firestore-release.rules",import.meta.url),"utf8");
const projectId="demo-workspace-release-rules";
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore();
const other=env.authenticatedContext("bob",{email_verified:true}).firestore();
const path=["users","alice","projects","p"];
test("release rules reserve all Workspace records and activation to service",async()=>{
 try{
  await assertSucceeds(setDoc(doc(owner,"users","alice"),{displayName:"Alice"}));
  await assertSucceeds(setDoc(doc(owner,...path),{title:"Proyecto",status:"active"}));
  await assertFails(updateDoc(doc(owner,...path),{workspaceVersion:1,treeRevision:1}));
  await env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();await updateDoc(doc(db,...path),{workspaceVersion:1,treeRevision:1,workspaceActivationId:"activation"});
   await setDoc(doc(db,...path,"wsPages","page"),{title:"Confirmada"});
   await setDoc(doc(db,"workspaceServiceControl","release"),{enabled:false});
  });
  for(const kind of ["wsPages","wsBlocks","wsRevisions","wsOperations","wsTasks","wsProtocol"]){
   await assertFails(setDoc(doc(owner,...path,kind,"x"),{title:"No"}));
   await assertFails(getDoc(doc(owner,...path,kind,"x")));
  }
  await assertFails(updateDoc(doc(owner,...path,"wsPages","page"),{title:"Alterada"}));
  await assertFails(deleteDoc(doc(owner,...path,"wsPages","page")));
  await assertFails(updateDoc(doc(owner,...path),{deleting:true}));
  await assertFails(updateDoc(doc(owner,...path),{treeRevision:2,lastTreeOperationId:"x",lastTreePageId:"page"}));
  await assertFails(setDoc(doc(owner,"workspaceServiceControl","release"),{enabled:true}));
  await assertFails(setDoc(doc(owner,"users","alice","workspaceLifecycle","project-p"),{state:"purging"}));
  await assertFails(getDoc(doc(other,...path)));
  await assertSucceeds(updateDoc(doc(owner,...path),{title:"Título legítimo"}));
  assert.equal((await getDoc(doc(owner,...path))).data().title,"Título legítimo");
 }finally{await env.cleanup();}
});

test("exact release rules allow only trusted service to activate and save pages",async()=>{
 const fixture=await initializeTestEnvironment({projectId:"demo-workspace-release-service",firestore:{rules}}),id="demo-workspace-release-service";
 const alice=fixture.authenticatedContext("alice",{email_verified:true}).firestore();
 const admin=new Firestore({projectId:id,host:process.env.FIRESTORE_EMULATOR_HOST,ssl:false});
 const scope={scopeKind:"project",projectId:"p"},clock=1700000000000,sec=clock/1000,releaseId="qa-release",rulesDigest="c".repeat(64);
 const config={enabled:true,projectId:id,releaseId,rulesDigest,db:admin,FieldValue,Timestamp,now:()=>clock,verifyIdToken:async(token,revoked)=>{
  if(token!=="aaa.bbb.ccc"||revoked!==true)throw Error("Invalid fixture identity");
  return {uid:"alice",sub:"alice",aud:id,iss:"https://securetoken.google.com/"+id,email_verified:true,auth_time:sec-20,iat:sec-10,exp:sec+300,firebase:{}};
 }};
 const call=(service,method,args=[])=>service.dispatch("Bearer aaa.bbb.ccc",JSON.stringify({scope,method,args}));
 try{
  await fixture.clearFirestore();
  await assertSucceeds(setDoc(doc(alice,"users","alice"),{displayName:"Alice"}));
  await assertSucceeds(setDoc(doc(alice,...path),{title:"Proyecto existente",status:"active"}));
  await admin.doc("workspaceServiceControl/release").set({enabled:true,releaseId,rulesDigest});
  const service=createWorkspaceAdminService(config);
  assert.equal((await call(service,"activate",["activate-p"])).status,"activated");
  const op={operationId:"create-p",expectedTreeRevision:1,intent:{kind:"create",id:"page-p",title:"Reflexión",parentPageId:null,beforeId:null,templateId:"free",icon:"page",blockIds:[]}};
  assert.equal((await call(service,"mutateTree",[op])).status,"confirmed");
  const empty=await call(service,"readPage",["page-p"]);
  assert.equal((await call(service,"mutateStructure",[{operationId:"insert-p",pageId:"page-p",expectedStructureRevision:empty.structureRevision,expectedRevisions:[],intent:{kind:"insert",newId:"block-p",type:"paragraph",beforeId:null}}])).status,"confirmed");
  const save={operationId:"save-p",blockId:"block-p",expectedRevision:1,payload:{content:[{text:"Investigación filosófica"}]}};
  assert.equal((await call(service,"saveBlock",[save])).status,"confirmed");
  await assertFails(updateDoc(doc(alice,...path,"wsBlocks","block-p"),{payload:{content:[{text:"Alterado"}]}}));
  assert.equal((await call(createWorkspaceAdminService(config),"readPage",["page-p"])).blocks[0].payload.content[0].text,"Investigación filosófica");
  await admin.doc("workspaceServiceControl/release").update({enabled:false});
  await assert.rejects(call(service,"readTree"),e=>e.code==="READ_ONLY");
 }finally{await admin.terminate();await fixture.cleanup();}
});
