import test from "node:test";
import assert from "node:assert/strict";
import { resolvePresentation } from "../js/shared/ui/presentation-policy.js";
import { createPresentationRequests } from "../js/workspace/application/presentation-requests.js";
const modes=["inline","side","modal","full"];
test("side request adapts below 816px without rewriting request",()=>{
  const p={requestedMode:"side",supportedModes:modes,width:390};
  assert.equal(resolvePresentation(p),"full");
  assert.equal(p.requestedMode,"side");
  assert.equal(resolvePresentation({...p,width:816}),"side");
});
test("only compatible available surfaces are selected",()=>{
  assert.equal(resolvePresentation({requestedMode:"side",supportedModes:["side"],width:390}),null);
  assert.equal(resolvePresentation({requestedMode:"modal",supportedModes:["modal","inline"],modalAvailable:false}),"inline");
  assert.equal(resolvePresentation({requestedMode:"inline",supportedModes:["inline","full"],inlineAvailable:false}),"full");
  assert.equal(resolvePresentation({requestedMode:"side",supportedModes:["full"],width:900}),null);
});
test("latest request wins even if old loader ignores cancellation",async()=>{
  const pending=new Map(), opened=[], discarded=[];
  const controller=createPresentationRequests({host:{open:item=>{opened.push(item);return true;}},
    load:(ref,{signal})=>new Promise(resolve=>pending.set(ref,{resolve,signal})),discard:item=>discarded.push(item)});
  const a=controller.requestOpen("a","inline"), b=controller.requestOpen("b","full");
  assert.equal(pending.get("a").signal.aborted,true);
  pending.get("b").resolve("B"); assert.equal(await b,true);
  pending.get("a").resolve("A"); assert.equal(await a,false);
  assert.deepEqual(opened,["B"]); assert.deepEqual(discarded,["A"]); controller.destroy();
});
test("scope cancellation and stale failures do not reopen or notify",async()=>{
  let resolve,reject,opened=0,errors=0,discarded=0;
  const c=createPresentationRequests({host:{open:()=>{opened++;return true;}},
    load:()=>new Promise((a,b)=>{resolve=a;reject=b;}),discard:()=>discarded++,onError:()=>errors++});
  const a=c.requestOpen("a"); c.cancel(); resolve({});
  assert.equal(await a,false); assert.equal(discarded,1);
  const b=c.requestOpen("b"); c.destroy(); reject(new Error("stale"));
  assert.equal(await b,false); assert.equal(opened,0); assert.equal(errors,0);
});
test("failed opening returns caller ownership and active load error is reported",async()=>{
  let discarded=0,errors=0;
  const c=createPresentationRequests({host:{open:()=>false},load:async ref=>{if(ref==="error")throw new Error("fixture");return {};},
    discard:()=>discarded++,onError:()=>errors++});
  assert.equal(await c.requestOpen("a"),false);
  assert.equal(await c.requestOpen("error"),false);
  assert.equal(discarded,1);assert.equal(errors,1);c.destroy();
});
