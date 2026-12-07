import test from "node:test";
import assert from "node:assert/strict";
import {createNotebookRevocationRecovery} from "../scripts/qa/workspace-editor-spike/notebook-revocation-recovery.mjs";
import {createNotebookDraftVault} from "../scripts/qa/workspace-editor-spike/notebook-draft-vault.mjs";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
const scope={scopeKind:"project",projectId:"p"};
test("revocation captures isolated composition evidence without replay",()=>{
 const recovery=createNotebookRevocationRecovery(),candidate={source:"composition",key:1,baseJson:{},candidateJson:{text:"未確定"},compositionText:"未確定"};
 recovery.observe(candidate);candidate.candidateJson.text="changed";
 assert.equal(recovery.capture(true).current.candidateJson.text,"未確定");
 recovery.observe(null);assert.equal(recovery.capture(),null);
 assert.equal(recovery.capture(true).unavailable,true);
});
test("recovered evidence is preserved separately from current rejected candidate",()=>{
 const old={current:{compositionText:"old"}},r=createNotebookRevocationRecovery(old);
 r.observe({source:"rejected",candidateJson:{text:"new"}});
 const value=r.capture(true);assert.equal(value.previous,old);assert.equal(value.current.candidateJson.text,"new");
 r.observe(null);assert.equal(r.capture(),old);
 r.discard();assert.equal(r.capture(),null);
});
test("revocation evidence follows exact owner and project, not the next account",()=>{
 const vault=createNotebookDraftVault(),model=createBlockDocument({scope,pageId:"a"});
 const evidence={current:{compositionText:"private A"}};
 vault.put("a",scope,model,evidence);
 assert.equal(vault.takeEntry("b",scope),null);
 assert.equal(vault.takeEntry("a",{...scope,projectId:"q"}),null);
 const entry=vault.takeEntry("a",scope);assert.equal(entry.model,model);assert.equal(entry.recovery,evidence);
 assert.equal(vault.takeEntry("a",scope),null);
});

test("oversized subsequent candidate retains the last complete evidence and marks loss",()=>{
 const r=createNotebookRevocationRecovery(null,{maxBytes:1024});
 r.observe({source:"composition",key:1,compositionText:"last complete"});
 r.observe({source:"composition",key:1,compositionText:"x".repeat(2048)});
 const evidence=r.capture(true);
 assert.equal(evidence.current.compositionText,"last complete");
 assert.equal(evidence.unavailable,true);
 r.observe(null);
 assert.equal(r.capture(),null);
});
test("failed candidate never erases previously recovered material",()=>{
 const previous={current:{compositionText:"prior recovery"},unavailable:false};
 const r=createNotebookRevocationRecovery(previous,{maxBytes:1024});
 r.observe({source:"rejected",candidateJson:{text:"x".repeat(2048)}});
 const evidence=r.capture(true);
 assert.equal(evidence.previous,previous);
 assert.equal(evidence.current,null);
 assert.equal(evidence.unavailable,true);
});
test("fresh bounded evidence replaces incomplete live candidate without replay",()=>{
 const r=createNotebookRevocationRecovery(null,{maxBytes:1024});
 r.observe({source:"composition",compositionText:"x".repeat(2048)});
 assert.equal(r.capture().unavailable,true);
 r.observe({source:"composition",compositionText:"complete"});
 assert.equal(r.capture().current.compositionText,"complete");
 assert.equal(r.capture().unavailable,false);
});
