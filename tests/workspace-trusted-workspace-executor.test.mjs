import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createPageTree} from "../js/workspace/domain/page-tree.js";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {encodePageRecord,encodeBlockRecord} from "../js/workspace/application/firestore-record-codec.js";
import {createSyntheticTrustedWorkspaceExecutor} from "../js/workspace/application/trusted-workspace-executor.js";
const scope={scopeKind:"project",projectId:"p"},root=["users","A","projects","p"],t={seconds:1,nanoseconds:0},key=p=>JSON.stringify(p);
const clone=v=>JSON.parse(JSON.stringify(v));
function fixture({repeat=false,lose=false,partial=false,deny=false,forged=false,ledger=false,existingStore=null}={}){
 const store=existingStore??new Map([[key(root),{workspaceVersion:1,status:"active",treeRevision:1,title:"Legacy"}]]);
 const pages=createPageTree([{id:"a",title:"A",parentPageId:null,rank:1024,status:"active",revision:1},{id:"b",title:"B",parentPageId:null,rank:2048,status:"active",revision:1}]);
 if(!existingStore)for(const p of pages.snapshot())store.set(key([...root,"wsPages",p.id]),encodePageRecord(p,{schemaVersion:1,structureRevision:1,createdAt:t,updatedAt:t}));
 const blocks=createBlockDocument({pageId:"a",scope,initial:["x","y"].map((id,i)=>({id,pageId:"a",rank:(i+1)*1024,status:"active",revision:1,schemaVersion:1,type:"paragraph",typeVersion:1,payload:{content:[{text:id==="x"?"Alpha":"Beta"}]}}))});
 if(!existingStore)for(const b of blocks.snapshot())store.set(key([...root,"wsBlocks",b.id]),encodeBlockRecord(b,{lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t},scope));
 const events=[],reservations=[];
 const executor=createSyntheticTrustedWorkspaceExecutor({synthetic:true,
  receiptDigest:ledger?async value=>createHash("sha256").update(value).digest("hex"):null,
  authorize:async(credential,s)=>{events.push("auth");return {uid:"A",emailVerified:credential==="token",allowed:!deny&&s.projectId==="p"};},
  allocateCheckpointId:({operationId,blockId})=>{reservations.push(blockId);return operationId==="op"?"history-"+blockId:"history-"+operationId+"-"+blockId;},
  runTransaction:async cb=>{
    let result,writes;
    for(let attempt=0;attempt<(repeat?2:1);attempt++){
      writes=[];let sealed=false;
      result=await cb({
        get:async path=>{assert.equal(sealed,false);events.push("get");return store.has(key(path))?clone(store.get(key(path))):null;},
        list:async(path,{pageId,limit})=>{assert.equal(sealed,false);assert.equal(limit,501);events.push("list");const records=[...store].flatMap(([k,data])=>{const p=JSON.parse(k);return p.length===path.length+1&&key(p.slice(0,-1))===key(path)&&(!pageId||data.pageId===pageId)?[{id:p.at(-1),data:clone(data)}]:[];});return {complete:!partial,records};},
        stageWrites:async value=>{assert.equal(sealed,false);sealed=true;events.push("stage");writes=value;}
      });
    }
    const next=new Map(store);
    for(const w of writes){const k=key(w.path);assert.equal(next.has(k),w.method==="update");next.set(k,{...(next.get(k)??{}),...clone(w.fields),...Object.fromEntries(w.serverTimestampFields.map(k=>[k,t]))});}
    store.clear();for(const [k,v] of next)store.set(k,v);
    if(lose)throw Error("lost ack");
    return forged?{...result}:result;
  }
 });
 return {executor,store,events,reservations};
}
const tree=(kind,intent)=>({kind,scope,operation:{operationId:"op",expectedTreeRevision:1,intent}});
const template=()=>tree("template",{kind:"create",id:"new",title:"Protocolo",parentPageId:null,beforeId:null,templateId:"protocol",icon:"page",blockIds:Array.from({length:7},(_,i)=>"h"+i)});
const movement=()=>tree("pageMove",{kind:"move",id:"a",parentPageId:"b",beforeId:null});
const structural=(kind,intent)=>({kind,scope,operation:{operationId:"op",pageId:"a",expectedStructureRevision:1,expectedRevisions:[{id:"x",revision:1},{id:"y",revision:1}],intent}});
const join=()=>structural("complex",{kind:"join",id:"x",followingId:"y"});
const reject=(p,code)=>assert.rejects(p,e=>e.code===code);
test("explicit synthetic port required",()=>assert.throws(()=>createSyntheticTrustedWorkspaceExecutor({synthetic:false})));
test("template routed and acknowledged only after synthetic commit, no payload in receipt",async()=>{const s=fixture(),a=await s.executor.execute(template(),"token");assert.equal(a.synthetic,true);assert.equal(a.writeCount,9);assert.equal(a.treeRevision,2);assert.equal(s.store.get(key([...root,"wsBlocks","h0"])).type,"heading");assert.equal(Object.hasOwn(a,"writes"),false);assert.equal(s.events.at(-1),"stage");});
test("page movement uses same transaction and changes only target",async()=>{const s=fixture(),a=await s.executor.execute(movement(),"token");assert.equal(a.writeCount,2);assert.equal(s.store.get(key([...root,"wsPages","a"])).parentPageId,"b");});
test("block movement uses same transaction and keeps content",async()=>{const s=fixture(),a=await s.executor.execute(structural("blockMove",{kind:"move",id:"y",beforeId:"x"}),"token");assert.equal(a.structureRevision,2);assert.equal(s.store.get(key([...root,"wsBlocks","y"])).payload.content[0].text,"Beta");});
test("join reserves two history IDs before stage and retains both prior snapshots",async()=>{const s=fixture(),a=await s.executor.execute(join(),"token");assert.equal(a.writeCount,5);assert.deepEqual(s.reservations.sort(),["x","y"]);assert.equal(s.store.get(key([...root,"wsRevisions","history-y"])).snapshot.payload.content[0].text,"Beta");assert.equal(s.store.get(key([...root,"wsBlocks","y"])).status,"trashed");});
test("callback retry keeps checkpoint identities stable",async()=>{const s=fixture({repeat:true}),a=await s.executor.execute(join(),"token");assert.equal(a.writeCount,5);assert.equal(s.reservations.length,2);assert.equal(s.events.filter(e=>e==="stage").length,2);assert.equal(s.store.get(key([...root,"wsPages","a"])).structureRevision,2);});
test("caller cannot supply actor, observation, plan or unsupported command",async()=>{const s=fixture();for(const field of ["actor","observation","writes"]){await reject(s.executor.execute({...template(),[field]:{}},"token"),"INVALID");}await reject(s.executor.execute({...template(),kind:"toString"},"token"),"INVALID");assert.deepEqual(s.events,[]);});
test("unauthorized account or unverified token denied before reads",async()=>{const s=fixture({deny:true});await reject(s.executor.execute(template(),"token"),"UNAUTHENTICATED");assert.deepEqual(s.events,["auth"]);const t=fixture();await reject(t.executor.execute(template(),"bad"),"UNAUTHENTICATED");assert.deepEqual(t.events,["auth"]);});
test("partial observations fail without staging",async()=>{const s=fixture({partial:true});await reject(s.executor.execute(template(),"token"),"LIMIT");assert.ok(!s.events.includes("stage"));});
test("stale tree command rejected without writes",async()=>{const s=fixture(),c=template();c.operation.expectedTreeRevision=2;await reject(s.executor.execute(c,"token"),"CONFLICT");assert.ok(!s.events.includes("stage"));});
test("lost acknowledgement is ambiguous and no automatic reapply",async()=>{const s=fixture({lose:true});await reject(s.executor.execute(join(),"token"),"ACK_UNKNOWN");assert.equal(s.events.filter(e=>e==="stage").length,1);assert.equal(s.store.get(key([...root,"wsBlocks","y"])).status,"trashed");});
test("forged callback confirmation cannot be treated as receipt",async()=>{const s=fixture({forged:true});await reject(s.executor.execute(template(),"token"),"ACK_UNKNOWN");});
test("no-op transaction returns no writes",async()=>{const s=fixture(),a=await s.executor.execute(structural("blockMove",{kind:"move",id:"y",beforeId:null}),"token");assert.equal(a.noOp,true);assert.equal(a.writeCount,0);assert.ok(!s.events.includes("stage"));});

const restore=(extra={})=>({kind:"restoreCheckpoint",scope,operation:{operationId:"restore-1",pageId:"a",blockId:"x",expectedRevision:2,checkpointId:"history-x",...extra}});
test("restore after actual synthetic join uses same executor and does not unarchive second paragraph",async()=>{const s=fixture();await s.executor.execute(join(),"token");const a=await s.executor.execute(restore(),"token");assert.equal(a.writeCount,2);assert.equal(a.blockRevision,3);assert.equal(a.checkpointId,"history-restore-1-x");assert.equal(s.store.get(key([...root,"wsBlocks","x"])).payload.content[0].text,"Alpha");assert.equal(s.store.get(key([...root,"wsBlocks","y"])).status,"trashed");assert.equal(s.store.get(key([...root,"wsPages","a"])).structureRevision,2);assert.equal(s.store.get(key([...root,"wsRevisions",a.checkpointId])).sourceCheckpointId,"history-x");});
test("restore missing source does not stage or mutate",async()=>{const s=fixture();await reject(s.executor.execute(restore(),"token"),"NOT_FOUND");assert.ok(!s.events.includes("stage"));});
test("restore with stale CAS after join preserves all history",async()=>{const s=fixture();await s.executor.execute(join(),"token");const before=JSON.stringify([...s.store]);await reject(s.executor.execute(restore({expectedRevision:1}),"token"),"CONFLICT");assert.equal(JSON.stringify([...s.store]),before);});
test("restoration checkpoint can be restored again with fresh operation and revision",async()=>{const s=fixture();await s.executor.execute(join(),"token");const a=await s.executor.execute(restore(),"token");const b=await s.executor.execute(restore({operationId:"restore-2",expectedRevision:3,checkpointId:a.checkpointId}),"token");assert.equal(b.blockRevision,4);assert.deepEqual(s.store.get(key([...root,"wsBlocks","x"])).payload.content,[{text:"Alpha"},{text:"Beta"}]);});

test("receipt staged atomically with join, no raw content or credential in receipt",async()=>{const s=fixture({ledger:true});const a=await s.executor.execute(join(),"token"),h=s.store.get(key([...root,"wsOperations","op"]));assert.equal(a.writeCount,5);assert.equal(h.summary.writeCount,5);assert.match(h.fingerprint,/^[a-f0-9]{64}$/);assert.deepEqual(Object.keys(h).sort(),["createdAt","fingerprint","schemaVersion","summary"]);assert.ok(!JSON.stringify(h).includes("Alpha"));assert.ok(!JSON.stringify(h).includes("token"));});
test("lost ack reconciles with a newly constructed executor without changing documents",async()=>{const s=fixture({ledger:true,lose:true});await reject(s.executor.execute(join(),"token"),"ACK_UNKNOWN");const before=JSON.stringify([...s.store]),next=fixture({ledger:true,existingStore:s.store});const found=await next.executor.reconcile(join(),"token");assert.equal(found.status,"committed");assert.equal(found.receipt.structureRevision,2);assert.equal(JSON.stringify([...s.store]),before);assert.ok(!next.events.includes("stage"));});
test("explicit same-command replay returns original receipt without reapplying changes",async()=>{const s=fixture({ledger:true});await s.executor.execute(join(),"token");const before=JSON.stringify([...s.store]),next=fixture({ledger:true,existingStore:s.store});const a=await next.executor.execute(join(),"token");assert.equal(a.replayed,true);assert.equal(a.structureRevision,2);assert.equal(JSON.stringify([...s.store]),before);assert.ok(!next.events.includes("stage"));});
test("same operation ID with different command rejected before staging",async()=>{const s=fixture({ledger:true});await s.executor.execute(join(),"token");const altered=structural("complex",{kind:"duplicate",id:"x",newId:"new"});await reject(s.executor.reconcile(altered,"token"),"CONFLICT");await reject(s.executor.execute(altered,"token"),"CONFLICT");assert.equal(s.store.has(key([...root,"wsBlocks","new"])),false);});
test("receipt remains evidence after later block changes and archived root",async()=>{const s=fixture({ledger:true});await s.executor.execute(join(),"token");await s.executor.execute(restore(),"token");s.store.set(key(root),{...s.store.get(key(root)),status:"archived"});const a=await s.executor.reconcile(join(),"token");assert.equal(a.status,"committed");assert.equal(a.receipt.structureRevision,2);assert.equal(s.store.get(key([...root,"wsBlocks","x"])).revision,3);});
test("absent receipt is unknown, not failed; reconcile read only",async()=>{const s=fixture({ledger:true});const a=await s.executor.reconcile(join(),"token");assert.deepEqual(a,{status:"unknown",receipt:null});assert.ok(!s.events.includes("stage"));});
test("unverified and wrong project reconciliation denied without reads",async()=>{const s=fixture({ledger:true});await reject(s.executor.reconcile(join(),"bad"),"UNAUTHENTICATED");await reject(s.executor.reconcile({...join(),scope:{scopeKind:"project",projectId:"other"}},"token"),"UNAUTHENTICATED");assert.deepEqual(s.events,["auth","auth"]);});
test("purging root blocks receipt reconciliation",async()=>{const s=fixture({ledger:true});await s.executor.execute(join(),"token");s.store.set(key(root),{...s.store.get(key(root)),purging:true});await reject(s.executor.reconcile(join(),"token"),"NOT_FOUND");});
test("no-op with ledger records result but does not change domain counters",async()=>{const s=fixture({ledger:true}),request=structural("blockMove",{kind:"move",id:"y",beforeId:null});const a=await s.executor.execute(request,"token");assert.equal(a.noOp,true);assert.equal(a.writeCount,0);assert.equal(s.store.get(key([...root,"wsPages","a"])).structureRevision,1);assert.equal((await s.executor.reconcile(request,"token")).status,"committed");});
test("retry of callback preserves reservations and stages one receipt in final commit",async()=>{const s=fixture({ledger:true,repeat:true});await s.executor.execute(join(),"token");assert.equal(s.reservations.length,2);assert.equal([...s.store.keys()].filter(k=>k.includes("wsOperations")).length,1);});
test("corrupt receipt fails closed instead of retrying writes",async()=>{const s=fixture({ledger:true});await s.executor.execute(join(),"token");const k=key([...root,"wsOperations","op"]);s.store.set(k,{...s.store.get(k),summary:{...s.store.get(k).summary,structureRevision:99}});await reject(s.executor.reconcile(join(),"token"),"INVALID");await reject(s.executor.execute(join(),"token"),"INVALID");assert.equal(s.events.filter(e=>e==="stage").length,1);});
test("legacy synthetic mode cannot reconcile without explicit ledger",async()=>{const s=fixture();await reject(s.executor.reconcile(join(),"token"),"INVALID");});

test("global account fence denies execute and reconcile before domain reads or stage",async()=>{const s=fixture({ledger:true});s.store.set(key(["workspaceAccountLifecycle","A"]),{state:"purging"});await reject(s.executor.execute(join(),"token"),"NOT_FOUND");await reject(s.executor.reconcile(join(),"token"),"NOT_FOUND");assert.deepEqual(s.events,["auth","get","auth","get"]);});

test("scope tombstone denies trusted execute and receipt replay even if root reappears",async()=>{
 const s=fixture({ledger:true});await s.executor.execute(join(),"token");
 const tombstone=key(["users","A","workspaceLifecycle","project-p"]);
 for(const f of [{state:"purging"},{state:"completed"},{}]){
  s.store.set(tombstone,f);const before=JSON.stringify([...s.store]);s.events.length=0;
  await reject(s.executor.execute(join(),"token"),"NOT_FOUND");await reject(s.executor.reconcile(join(),"token"),"NOT_FOUND");
  assert.deepEqual(s.events,["auth","get","get","auth","get","get"]);assert.equal(JSON.stringify([...s.store]),before);
 }
});
