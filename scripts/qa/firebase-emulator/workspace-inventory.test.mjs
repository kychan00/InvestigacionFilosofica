import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {initializeTestEnvironment} from "@firebase/rules-unit-testing";
import {doc,setDoc} from "firebase/firestore";
import {createWorkspaceInventoryEmulator} from "./workspace-inventory-emulator.mjs";
const projectId="demo-workspace-inventory";
if(!/^(127\.0\.0\.1|localhost):\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST||""))throw Error("Local emulator required");
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const scanner=createWorkspaceInventoryEmulator(projectId),token="verified-alice-fixture";
const u=["users","alice"],p=[...u,"projects","p"],scope={scopeKind:"project",projectId:"p"},accountFence=["workspaceAccountLifecycle","alice"],scopeFence=[...u,"workspaceLifecycle","project-p"];
const accountRequest={operationId:"account-op"},scopeRequest={scope,operationId:"scope-op",activationId:"activation"};
async function seed(rows){
 await env.clearFirestore();
 await env.withSecurityRulesDisabled(async ctx=>{for(const [path,data] of rows)await setDoc(doc(ctx.firestore(),...path),data);});
}
const accountJob={schemaVersion:1,operationId:"account-op",state:"purging"};
const scopeJob={schemaVersion:1,operationId:"scope-op",activationId:"activation",state:"purging"};
test("Admin metadata lists existing orphan note under absent profile and project",async()=>{
 const orphan=[...p,"notes","orphan"];
 await seed([[accountFence,accountJob],[orphan,{title:"Synthetic"}],[["users","bob","library","other"],{title:"Other"}]]);
 const inventory=await scanner.inspectAccount(accountRequest,token);
 assert.equal(inventory.complete,true);assert.deepEqual(inventory.leaves,[{path:orphan,exists:true,descendantsEmpty:true}]);
});
test("unknown nested collection blocks entire account inventory without deleting records",async()=>{
 await seed([[accountFence,accountJob],[[...u,"library","safe"],{}],[[...p,"notes","absent","unknown","hidden"],{}]]);
 assert.deepEqual(await scanner.inspectAccount(accountRequest,token),{complete:false,unknownDescendants:true,leaves:[],hasMore:false});
});
test("scope scan requires matching lock and includes receipts without including library",async()=>{
 const receipt=[...p,"wsOperations","op"];
 await seed([[scopeFence,scopeJob],[p,{purging:true,purgeOperationId:"scope-op",workspaceActivationId:"activation"}],[receipt,{}],[[...u,"library","safe"],{}]]);
 assert.deepEqual(await scanner.inspectScope(scopeRequest,token),{complete:true,unknownDescendants:false,paths:[receipt],hasMore:false});
 await assert.rejects(scanner.inspectScope({...scopeRequest,activationId:"other"},token),e=>e.code==="CONFLICT");
 await assert.rejects(scanner.inspectScope(scopeRequest,"wrong"),e=>e.code==="UNAUTHENTICATED");
});
test("completed scope still exposes orphan descendants under missing root",async()=>{
 const orphan=[...p,"notes","late"];
 await seed([[scopeFence,{...scopeJob,state:"completed"}],[orphan,{}]]);
 const result=await scanner.inspectScope(scopeRequest,token);assert.deepEqual(result.paths,[orphan]);
});
test("inventory refuses non-demo target and missing or foreign job",async()=>{
 assert.throws(()=>createWorkspaceInventoryEmulator("production-project"));
 await seed([]);await assert.rejects(scanner.inspectAccount(accountRequest,token),e=>e.code==="CONFLICT");
 await seed([[accountFence,{...accountJob,operationId:"other"}]]);
 await assert.rejects(scanner.inspectAccount(accountRequest,token),e=>e.code==="CONFLICT");
});
test.after(async()=>{await scanner.close();await env.cleanup();});
