import test from "node:test";
import assert from "node:assert/strict";
import {accountFencePath,assertAccountUnfenced,planAccountPurgeStart,accountFencedRuleBudget} from "../js/workspace/application/workspace-account-fence.js";
const actor={uid:"A",emailVerified:true,revocationChecked:true,authTime:1000},request={operationId:"delete-account",confirmation:"ELIMINAR MI CUENTA DEFINITIVAMENTE",backupOffered:true};
const setup=()=>({actor,request:{...request},now:2000,observation:{account:{displayName:"A"},fence:null}});
const err=(fn,code)=>assert.throws(fn,e=>e.code===code);
test("account fence is outside removable user root and rejects unsafe UID",()=>{assert.deepEqual(accountFencePath("A"),["workspaceAccountLifecycle","A"]);err(()=>accountFencePath("../A"),"INVALID");});
test("only explicit null absence permits writes",()=>{assert.doesNotThrow(()=>assertAccountUnfenced(null));for(const f of [undefined,{},false,{state:"completed"},{state:"purging"}])err(()=>assertAccountUnfenced(f),"NOT_FOUND");});
test("account purge start creates only private external lock",()=>{const p=planAccountPurgeStart(setup());assert.equal(p.authorized,false);assert.deepEqual(p.writes,[{method:"create",path:["workspaceAccountLifecycle","A"],fields:{schemaVersion:1,operationId:"delete-account",state:"purging"},serverTimestampFields:["createdAt","updatedAt"]}]);});
test("account purge start rejects missing explicit confirmation and backup offer",()=>{const s=setup();s.request.confirmation="yes";err(()=>planAccountPurgeStart(s),"INVALID");s.request.confirmation=request.confirmation;s.request.backupOffered=false;err(()=>planAccountPurgeStart(s),"INVALID");});
test("account purge requires recent verified token and revocation check",()=>{const s=setup();s.now=301001;err(()=>planAccountPurgeStart(s),"UNAUTHENTICATED");s.now=2000;s.actor={...actor,revocationChecked:false};err(()=>planAccountPurgeStart(s),"UNAUTHENTICATED");});
test("same job replays without creating fence again and other command conflicts",()=>{const s=setup(),f={schemaVersion:1,operationId:"delete-account",state:"purging",createdAt:{},updatedAt:{}};s.observation.fence=f;assert.deepEqual(planAccountPurgeStart(s).writes,[]);s.request.operationId="different";err(()=>planAccountPurgeStart(s),"CONFLICT");});
test("eight-level save and seven-level named checkpoint theoretical cap",()=>{assert.equal(accountFencedRuleBudget("save",{depth:8}).total,10);assert.equal(accountFencedRuleBudget("save",{depth:9}).withinDocumentedLimits,false);assert.equal(accountFencedRuleBudget("named",{depth:7}).total,10);assert.equal(accountFencedRuleBudget("named",{depth:8}).withinDocumentedLimits,false);});
test("restore and page creation account for additional fence access",()=>{assert.equal(accountFencedRuleBudget("restoreCheckpoint",{depth:5}).operations[0].calls,10);assert.equal(accountFencedRuleBudget("restoreCheckpoint",{depth:6}).withinDocumentedLimits,false);assert.equal(accountFencedRuleBudget("freePage",{depth:8}).operations[1].calls,10);});
test("structural triple and empty block pair remain within arithmetic caps",()=>{assert.equal(accountFencedRuleBudget("emptyBlock").total,8);assert.equal(accountFencedRuleBudget("blockStatus").total,15);assert.equal(accountFencedRuleBudget("blockStatus").withinDocumentedLimits,true);});
test("legacy 450 ledger and 62 link writes cannot be certified without cache measurements",()=>{assert.equal(accountFencedRuleBudget("legacyLedger",{writes:450}).total,450);assert.equal(accountFencedRuleBudget("legacyLinks",{writes:62}).total,124);assert.equal(accountFencedRuleBudget("legacyLedger",{writes:450}).withinDocumentedLimits,false);assert.equal(accountFencedRuleBudget("legacyLinks",{writes:62}).measured,false);});

test("scope-fenced estimate reserves one extra lookup per scoped write without assuming cache",()=>{
 assert.equal(accountFencedRuleBudget("save",{depth:1,scopeFence:true}).total,4);
 assert.equal(accountFencedRuleBudget("save",{depth:8,scopeFence:true}).withinDocumentedLimits,false);
 assert.equal(accountFencedRuleBudget("legacyLinks",{writes:62,scopeFence:true}).total,186);
 assert.equal(accountFencedRuleBudget("legacyLedger",{writes:450,scopeFence:true}).total,450);
 assert.equal(accountFencedRuleBudget("blockStatus",{scopeFence:true}).total,18);
});
