import test from "node:test";
import assert from "node:assert/strict";
import {notebookQaScope,otherNotebookQaScope} from "../scripts/qa/workspace-editor-spike/notebook-project-scope.mjs";
test("QA project scopes are fixed, immutable and alternate without path injection",()=>{
 const a=notebookQaScope("qa-project"),b=otherNotebookQaScope(a);
 assert.deepEqual(b,{scopeKind:"project",projectId:"qa-project-other"});
 assert.deepEqual(otherNotebookQaScope(b),a);assert.ok(Object.isFrozen(a));assert.ok(Object.isFrozen(b));
 for(const id of ["../users/bob","qa-project/notes","unknown",null])assert.throws(()=>notebookQaScope(id));
 assert.throws(()=>otherNotebookQaScope({scopeKind:"personal"}));
});
