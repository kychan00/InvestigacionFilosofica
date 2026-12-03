import test from "node:test";
import assert from "node:assert/strict";
import { createShellNavigation } from "../js/workspace/navigation/shell-navigation.js";

test("shell navigation preserves project context and returns to previous route",()=>{
  const n=createShellNavigation({projectIds:["a","b"],initialProject:"a"});
  assert.equal(n.navigate("projects"),true);assert.equal(n.navigate("document","b"),true);
  assert.deepEqual(n.state,{route:"document",projectId:"b"});
  assert.equal(n.back(),true);assert.deepEqual(n.state,{route:"projects",projectId:"a"});
  assert.equal(n.back(),true);assert.equal(n.state.route,"home");assert.equal(n.back(),false);
});
test("unknown route and project are rejected without changing state",()=>{
  const n=createShellNavigation({projectIds:["a"],initialProject:"a"});
  assert.equal(n.navigate("unknown"),false);assert.equal(n.navigate("library","other"),false);
  assert.equal(n.canGoBack,false);assert.equal(n.state.route,"home");
  assert.throws(()=>createShellNavigation({projectIds:["a"],initialProject:"b"}));
});
test("same route does not create history and document requires project",()=>{
  const n=createShellNavigation();
  assert.equal(n.navigate("home"),true);assert.equal(n.canGoBack,false);
  assert.equal(n.navigate("document"),false);
});
