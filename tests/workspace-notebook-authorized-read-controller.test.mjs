import test from "node:test";
import assert from "node:assert/strict";
import {createAuthorizedNotebookReadController} from "../scripts/qa/workspace-editor-spike/authorized-notebook-read-controller.mjs";
function setup(online=true){
 const flights=[],states=[],calls=[];
 const session={ended:false,read(){return new Promise((resolve,reject)=>flights.push({resolve,reject}));},disconnect(){calls.push("offline");},invalidate(){calls.push("invalidate");}};
 const controller=createAuthorizedNotebookReadController({session,online,onState:s=>states.push(s)});
 return {controller,session,flights,states,calls};
}
test("offline immediately clears availability and requires explicit fresh read on reconnect",async()=>{
 const {controller,flights,states,calls}=setup();
 const first=controller.load();flights[0].resolve();assert.equal(await first,true);
 controller.disconnect();assert.equal(controller.state,"offline");assert.deepEqual(calls,["offline"]);
 assert.equal(await controller.load(),false);controller.reconnect();assert.equal(controller.state,"idle");assert.equal(flights.length,1);
 const fresh=controller.load();flights[1].resolve();assert.equal(await fresh,true);
 assert.deepEqual(states,["reading","ready","offline","idle","reading","ready"]);
});
test("late success and failure cannot change a newer read state",async()=>{
 const {controller,flights}=setup();const old=controller.load();
 controller.disconnect();controller.reconnect();const fresh=controller.load();
 flights[0].resolve();assert.equal(await old,false);assert.equal(controller.state,"reading");
 flights[1].resolve();assert.equal(await fresh,true);
 const failed=controller.load();controller.invalidate();const next=controller.load();
 flights[2].reject(Object.assign(Error("offline"),{code:"OFFLINE"}));assert.equal(await failed,false);
 assert.equal(controller.state,"reading");flights[3].resolve();assert.equal(await next,true);
});
test("timeout is retryable but no automatic request or re-open",async()=>{
 const {controller,flights}=setup();const request=controller.load();
 flights[0].reject(Object.assign(Error("timeout"),{code:"OFFLINE"}));assert.equal(await request,false);
 assert.equal(controller.state,"unavailable");assert.equal(flights.length,1);
 const retry=controller.load();flights[1].resolve();assert.equal(await retry,true);
});
test("initial offline, terminal session and destroy suppress publication",async()=>{
 const {controller,flights,session,states}=setup(false);assert.equal(await controller.load(),false);
 controller.reconnect();const first=controller.load();session.ended=true;flights[0].resolve();
 assert.equal(await first,false);assert.equal(await controller.load(),false);
 controller.destroy();controller.disconnect();controller.reconnect();assert.deepEqual(states,["idle","reading"]);
});

test("authoritative denial retires read controls and calls owner boundary once",async()=>{
 const events=[],session={ended:false,read:async()=>{throw Object.assign(new Error("denied"),{code:"READ_ONLY"});},disconnect(){},invalidate(){}};
 const ctl=createAuthorizedNotebookReadController({session,onState:s=>events.push(s),onDenied:()=>events.push("retire")});
 assert.equal(await ctl.load(),false);assert.equal(ctl.state,"denied");
 assert.equal(await ctl.load(),false);assert.deepEqual(events,["reading","denied","retire"]);
});
test("stale denial after disconnect does not retire a newer session view",async()=>{
 let reject,denied=0;const session={ended:false,read:()=>new Promise((_,r)=>{reject=r;}),disconnect(){},invalidate(){}};
 const ctl=createAuthorizedNotebookReadController({session,onDenied:()=>denied++});
 const pending=ctl.load();ctl.disconnect();reject(Object.assign(new Error("late"),{code:"NOT_FOUND"}));
 assert.equal(await pending,false);assert.equal(denied,0);assert.equal(ctl.state,"offline");
});

test("authoritative denial remains terminal across reconnect and invalidation",async()=>{
 let reads=0,retired=0;
 const session={ended:false,read:async()=>{reads++;throw Object.assign(Error("denied"),{code:"NOT_FOUND"});},disconnect(){},invalidate(){}};
 const ctl=createAuthorizedNotebookReadController({session,onDenied:()=>retired++});
 assert.equal(await ctl.load(),false);ctl.disconnect();ctl.reconnect();ctl.invalidate();
 assert.equal(ctl.state,"denied");assert.equal(await ctl.load(),false);assert.equal(reads,1);assert.equal(retired,1);
});
