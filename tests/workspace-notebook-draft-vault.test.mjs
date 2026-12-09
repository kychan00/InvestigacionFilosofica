import test from "node:test";
import assert from "node:assert/strict";
import {createNotebookDraftVault,parkNotebookDraft} from "../scripts/qa/workspace-editor-spike/notebook-draft-vault.mjs";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
const scope={scopeKind:"project",projectId:"p"};
const model=(s=scope)=>createBlockDocument({scope:s,pageId:"a"});
test("draft vault isolates same project ID by owner and restores exact model only once",()=>{
 const vault=createNotebookDraftVault(),a=model(),b=model();
 a.insert({id:"a",payload:{content:[{text:"Texto A"}]}});
 b.insert({id:"a",payload:{content:[{text:"Texto B"}]}});
 vault.put("alice",scope,a);vault.put("bob",scope,b);
 assert.equal(vault.take("other",scope),null);
 assert.equal(vault.take("bob",scope),b);assert.equal(vault.take("bob",scope),null);
 assert.equal(vault.take("alice",scope),a);assert.equal(vault.size,0);
});
test("draft vault refuses another scope and never evicts existing draft at capacity",()=>{
 const vault=createNotebookDraftVault({capacity:1}),a=model();
 vault.put("alice",scope,a);assert.equal(vault.hasRoom("bob",scope),false);
 assert.throws(()=>vault.put("bob",scope,model()));
 assert.throws(()=>vault.put("alice",{scopeKind:"project",projectId:"q"},a));
 assert.equal(vault.take("alice",scope),a);
 vault.put("alice",scope,a);vault.clear();assert.equal(vault.take("alice",scope),null);
});

test("project switch reserves capacity for next active draft and never evicts",()=>{
 const vault=createNotebookDraftVault({capacity:3}),q={...scope,projectId:"q"};
 vault.put("bob",scope,model());vault.put("charlie",scope,model());
 assert.equal(vault.canSwitch("alice",scope,q),false);
 vault.take("charlie",scope);
 assert.equal(vault.canSwitch("alice",scope,q),true);
 vault.put("alice",scope,model());const qModel=model(q);vault.put("alice",q,qModel);
 assert.equal(vault.canSwitch("alice",scope,q),true);
 assert.equal(vault.canSwitch("alice",scope,scope),false);
 assert.equal(vault.take("alice",q),qModel);
});
test("separate vault instances do not share even identical owner and project",()=>{
 const tabA=createNotebookDraftVault(),tabB=createNotebookDraftVault(),a=model(),b=model();
 tabA.put("alice",scope,a);tabB.put("alice",scope,b);
 assert.equal(tabA.take("alice",scope),a);assert.equal(tabB.take("alice",scope),b);
 tabA.put("alice",scope,a);tabB.clear();assert.equal(tabA.take("alice",scope),a);
});

test("failed recovery capture preserves the canonical draft and explicitly marks incomplete evidence",()=>{
 const vault=createNotebookDraftVault(),m=model();
 m.insert({id:"a",payload:{content:[{text:"canonical QA"}]}});
 const surface={model:m,captureRecovery(forced){assert.equal(forced,true);throw Error("unavailable");}};
 parkNotebookDraft(vault,{uid:"alice",scope,surface},true);
 assert.equal(vault.takeEntry("bob",scope),null);
 const entry=vault.takeEntry("alice",scope);
 assert.equal(entry.model,m);
 assert.deepEqual(entry.recovery,{previous:null,current:null,unavailable:true});
});
test("successful parking keeps evidence without replaying or replacing the model",()=>{
 const vault=createNotebookDraftVault(),m=model(),evidence={current:{compositionText:"draft QA"}};
 parkNotebookDraft(vault,{uid:"alice",scope,surface:{model:m,captureRecovery(forced){assert.equal(forced,false);return evidence;}}});
 const entry=vault.takeEntry("alice",scope);
 assert.equal(entry.model,m);assert.equal(entry.recovery,evidence);
});
