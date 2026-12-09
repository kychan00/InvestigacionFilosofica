import test from "node:test";
import assert from "node:assert/strict";
import {runNotebookCleanup} from "../scripts/qa/workspace-editor-spike/notebook-cleanup.mjs";
test("cleanup attempts every independent step in order despite multiple failures",()=>{
 const order=[];
 assert.throws(()=>runNotebookCleanup([()=>order.push("hide"),()=>{order.push("editor");throw Error("private data");},()=>order.push("host"),()=>{order.push("remove");throw Error("private token");},()=>order.push("revoke")]),{message:"Notebook cleanup incomplete"});
 assert.deepEqual(order,["hide","editor","host","remove","revoke"]);
});
test("successful cleanup does not report an error",()=>{let n=0;runNotebookCleanup([()=>n++,()=>n++]);assert.equal(n,2);});
