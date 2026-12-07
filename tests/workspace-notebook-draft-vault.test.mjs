import test from "node:test";
import assert from "node:assert/strict";
import {createNotebookDraftVault} from "../scripts/qa/workspace-editor-spike/notebook-draft-vault.mjs";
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
