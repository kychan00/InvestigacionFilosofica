import test from "node:test";
import {createTrustedEmulator} from "./workspace-trusted-emulator.mjs";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment,assertSucceeds,assertFails} from "@firebase/rules-unit-testing";
import {doc,getDoc,setDoc,updateDoc,serverTimestamp,Timestamp,writeBatch} from "firebase/firestore";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId:"demo-workspace-create-candidate",firestore:{rules}});
const trusted=createTrustedEmulator("demo-workspace-create-candidate");
const owner=env.authenticatedContext("alice",{email_verified:true}).firestore(),other=env.authenticatedContext("bob",{email_verified:true}).firestore();
const project=["users","alice","projects","p"],personal=["users","alice","workspace","personal"],ts=Timestamp.fromMillis(1000);
const at=(path,db=owner,...parts)=>doc(db,...path,...parts);
const page=(parentPageId=null,status="active")=>({schemaVersion:1,title:"P",parentPageId,rank:1024,status,revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:ts,updatedAt:ts});
const freshPage=(parentPageId=null)=>({...page(parentPageId),title:"Nueva página",createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
const freshBlock=(type="paragraph",payload={content:[]},op="insert-1",pageId="a")=>({schemaVersion:1,pageId,rank:1024,status:"active",revision:1,type,typeVersion:1,payload,lastOperationId:op,lastOperationKind:"structure",createdAt:serverTimestamp(),updatedAt:serverTimestamp()});
async function seed({path=project,root={},pages={a:page()}}={}){
 await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(at(path,db),{...(path===personal?{schemaVersion:1}:{workspaceVersion:1,title:"Legacy"}),status:"active",treeRevision:1,...root});
  for(const [id,p] of Object.entries(pages))await setDoc(at(path,db,"wsPages",id),p);
 });
}
function createPage({path=project,db=owner,id="new",op="create-1",parent=null,revision=1,skip=[],rootPatch={},pagePatch={}}={}){
 const batch=writeBatch(db);
 if(!skip.includes("root"))batch.update(at(path,db),{treeRevision:revision+1,lastTreeOperationId:op,lastTreePageId:id,updatedAt:serverTimestamp(),...rootPatch});
 if(!skip.includes("page"))batch.set(at(path,db,"wsPages",id),{...freshPage(parent),...pagePatch});
 return batch.commit();
}
function createBlock({path=project,db=owner,id="new-block",op="insert-1",pageId="a",revision=1,type="paragraph",payload={content:[]},skip=[],pagePatch={},blockPatch={}}={}){
 const batch=writeBatch(db);
 if(!skip.includes("page"))batch.update(at(path,db,"wsPages",pageId),{structureRevision:revision+1,lastStructureOperationId:op,lastStructureBlockId:id,updatedAt:serverTimestamp(),...pagePatch});
 if(!skip.includes("block"))batch.set(at(path,db,"wsBlocks",id),{...freshBlock(type,payload,op,pageId),...blockPatch});
 return batch.commit();
}
test("free page creation and root counter commit together without replacing legacy metadata",async()=>{
 await seed();await assertSucceeds(createPage());const root=(await getDoc(at(project))).data(),p=(await getDoc(at(project,owner,"wsPages","new"))).data();
 assert.equal(root.title,"Legacy");assert.equal(root.treeRevision,2);assert.equal(root.lastTreePageId,"new");assert.equal(p.structureRevision,1);assert.equal(p.templateId,"free");
});
test("free page creation denies either missing member and mismatched counter or marker",async()=>{
 await seed();for(const part of ["root","page"])await assertFails(createPage({skip:[part]}));
 for(const rootPatch of [{treeRevision:3},{lastTreePageId:"a"},{workspaceVersion:2},{title:"Overwrite"},{deleting:true}])await assertFails(createPage({rootPatch}));
 assert.equal((await getDoc(at(project))).data().treeRevision,1);assert.equal((await getDoc(at(project,owner,"wsPages","new"))).exists(),false);
});
test("page creation denies existing ID, reused last op and marker-only legacy update",async()=>{
 await seed();await assertFails(createPage({id:"a"}));await assertFails(updateDoc(at(project),{lastTreeOperationId:"fake",lastTreePageId:"a"}));
 await assertSucceeds(createPage());await assertFails(createPage({id:"another",revision:2}));await assertSucceeds(createPage({id:"another",revision:2,op:"create-2"}));
});
test("one root marker cannot create two pages in same batch",async()=>{
 await seed();const b=writeBatch(owner);b.update(at(project),{treeRevision:2,lastTreeOperationId:"create-1",lastTreePageId:"one",updatedAt:serverTimestamp()});
 b.set(at(project,owner,"wsPages","one"),freshPage());b.set(at(project,owner,"wsPages","two"),freshPage());await assertFails(b.commit());
});
test("trusted subpage creation requires visible parent and max depth eight; client denied",async()=>{
 const make=parentPageId=>trusted.execute("freePage",{scopeKind:"project",projectId:"p"},{operationId:"create-1",expectedTreeRevision:1,intent:{kind:"create",id:"new",title:"Nueva página",parentPageId,beforeId:null,templateId:"free",icon:"page",blockIds:[]}});
 for(const depth of [7,8]){
  const pages=Object.fromEntries(Array.from({length:depth},(_,i)=>["p"+i,page(i?"p"+(i-1):null)]));await seed({pages});
  const parent="p"+(depth-1);await assertFails(createPage({parent}));
  if(depth===7){const receipt=await make(parent);assert.equal(receipt.treeRevision,2);assert.equal((await getDoc(at(project,owner,"wsPages","new"))).data().parentPageId,parent);}
  else {await assert.rejects(make(parent));assert.equal((await getDoc(at(project,owner,"wsPages","new"))).exists(),false);}
 }
 await seed({pages:{a:page(null,"trashed")}});for(const parent of ["a","missing","new"]){await assertFails(createPage({parent}));await assert.rejects(make(parent));}
});
test("non-free template and invalid page metadata denied",async()=>{
 await seed();for(const pagePatch of [{templateId:"protocol",kind:"template",outline:["Objeto"]},{revision:2},{structureRevision:2},{rank:0},{title:" "},{icon:"other"},{createdAt:ts},{status:"trashed"},{favorite:true},{uid:"alice"}])await assertFails(createPage({pagePatch}));
});
test("create each supported empty block with a single page revision increment",async()=>{
 const cases=[["paragraph",{content:[]}],["heading",{level:2,content:[]}],["quoteText",{content:[]}],["list",{kind:"bullet",items:[{content:[]}]}],["todo",{content:[],checked:false}],["divider",{}]];
 await seed();let revision=1;
 for(const [type,payload] of cases){const id="block-"+revision;await assertSucceeds(createBlock({id,op:"insert-"+revision,revision,type,payload}));assert.deepEqual((await getDoc(at(project,owner,"wsBlocks",id))).data().payload,payload);revision++;}
 const p=(await getDoc(at(project,owner,"wsPages","a"))).data();assert.equal(p.structureRevision,7);assert.equal(p.revision,1);assert.equal((await getDoc(at(project))).data().treeRevision,1);
});
test("block creation denies missing page bump or missing block and mismatched marker",async()=>{
 await seed();for(const part of ["page","block"])await assertFails(createBlock({skip:[part]}));
 for(const pagePatch of [{structureRevision:3},{lastStructureBlockId:"other"},{lastStructureOperationId:"other"},{title:"Overwrite"}])await assertFails(createBlock({pagePatch}));
 assert.equal((await getDoc(at(project,owner,"wsPages","a"))).data().structureRevision,1);assert.equal((await getDoc(at(project,owner,"wsBlocks","new-block"))).exists(),false);
});
test("block creation rejects nonempty payload, references, forged metadata and future versions",async()=>{
 await seed();
 await assertFails(createBlock({type:"pageRef",payload:{ref:{kind:"page",scopeKind:"project",projectId:"p",id:"a"}}}));
 await assertFails(createBlock({payload:{content:[{text:"Nonempty"}]}}));
 for(const blockPatch of [{revision:2},{typeVersion:2},{rank:0},{status:"trashed"},{lastOperationKind:"save"},{createdAt:ts},{pageId:"missing"}])await assertFails(createBlock({blockPatch}));
});
test("two new blocks cannot share one page revision",async()=>{
 await seed();const b=writeBatch(owner);b.update(at(project,owner,"wsPages","a"),{structureRevision:2,lastStructureOperationId:"insert-1",lastStructureBlockId:"one",updatedAt:serverTimestamp()});
 for(const id of ["one","two"])b.set(at(project,owner,"wsBlocks",id),freshBlock());await assertFails(b.commit());
});
test("block creation in nested or archived page remains denied and no page is implicitly initialized",async()=>{
 await seed({pages:{a:page("parent"),parent:page()}});await assertFails(createBlock());
 await seed({pages:{a:page(null,"trashed")}});await assertFails(createBlock());
 await seed({pages:{}});await assertFails(createBlock());
});
test("personal creation succeeds, other identity and nonactive root denied",async()=>{
 await seed({path:personal});await assertFails(createPage({path:personal,db:other}));await assertSucceeds(createPage({path:personal}));await assertSucceeds(createBlock({path:personal}));
 await seed({root:{status:"archived"}});await assertFails(createPage());await assertFails(createBlock());
});
test("complete academic template remains denied to client; no partial records",async()=>{
 for(const sections of [["Objeto de estudio","Problemática","Problema y pregunta","Justificación","Objetivos","Metodología","Delimitación"],["Edición consultada","Pregunta y tesis del autor","Argumentos y conceptos","Citas y localizadores","Reflexiones y objeciones"]]){
  await seed();const b=writeBatch(owner);
  b.update(at(project),{treeRevision:2,lastTreeOperationId:"template-1",lastTreePageId:"new",updatedAt:serverTimestamp()});
  b.set(at(project,owner,"wsPages","new"),{...freshPage(),templateId:sections.length===7?"protocol":"reading",kind:"template",outline:sections});
  for(const [i,title] of sections.entries())b.set(at(project,owner,"wsBlocks","h"+i),{...freshBlock("heading",{level:2,content:[{text:title}]},"template-1","new"),rank:(i+1)*1024,lastOperationKind:"template"});
  await assertFails(b.commit());assert.equal((await getDoc(at(project))).data().treeRevision,1);assert.equal((await getDoc(at(project,owner,"wsPages","new"))).exists(),false);
  for(let i=0;i<sections.length;i++)assert.equal((await getDoc(at(project,owner,"wsBlocks","h"+i))).exists(),false);
 }
});
test.after(async()=>{await trusted.close();await env.cleanup();});
