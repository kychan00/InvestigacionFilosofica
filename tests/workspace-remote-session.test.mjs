import test from "node:test";
import assert from "node:assert/strict";
import {createWorkspaceRemoteSession} from "../js/workspace/application/workspace-remote-session.js";
import {createWorkspaceHttpHandler} from "../server/workspace/workspace-http-handler.mjs";
import {repositoryFail as fail} from "../js/workspace/application/workspace-repository-contract.js";
const scope={scopeKind:"project",projectId:"p"},endpoint="https://workspace.example.test/workspace",origin="https://profile.example.test";
test("remote session uses explicit bearer and scope without exposing UID or sending cookies",async()=>{
 const controller=new AbortController(),calls=[];
 const session=createWorkspaceRemoteSession({endpoint,scope,signal:controller.signal,isCurrent:()=>true,tokenProvider:async()=>"abc.def.ghi",request:async(url,init)=>{calls.push({url,init});return new Response(JSON.stringify({ok:true,result:{pages:[]}}));}});
 assert.deepEqual(await session.readTree(),{pages:[]});
 assert.equal(calls[0].url,endpoint);assert.equal(calls[0].init.credentials,"omit");assert.equal(calls[0].init.redirect,"error");
 assert.equal(calls[0].init.headers.authorization,"Bearer abc.def.ghi");assert.deepEqual(JSON.parse(calls[0].init.body),{scope,method:"readTree",args:[]});
 controller.abort();await assert.rejects(session.readTree(),e=>e.code==="SESSION_ENDED");assert.equal(calls.length,1);
});
test("network failure does not automatically replay a write",async()=>{
 let calls=0;const c=new AbortController(),s=createWorkspaceRemoteSession({endpoint,scope,signal:c.signal,isCurrent:()=>true,tokenProvider:async()=>"token",request:async()=>{calls++;throw Error("Private error");}});
 await assert.rejects(s.saveBlock({}),e=>e.code==="ACK_UNKNOWN");assert.equal(calls,1);await assert.rejects(s.readTree(),e=>e.code==="OFFLINE");assert.equal(calls,2);s.close();
});
test("HTTP handler rejects unapproved origins, bounds input and returns safe repository errors",async()=>{
 let calls=0;const handler=createWorkspaceHttpHandler({origin,service:{dispatch:async(auth,body)=>{calls++;assert.equal(auth,"Bearer abc.def.ghi");if(body==="bad")fail("CONFLICT","Private detail");return {confirmed:true};}}});
 const send=(body,from=origin)=>handler(new Request(endpoint,{method:"POST",headers:{origin:from,"content-type":"application/json",authorization:"Bearer abc.def.ghi"},body}));
 assert.equal((await send("{}", "https://other.example.test")).status,403);assert.equal(calls,0);
 assert.equal((await send("x".repeat(256*1024+1))).status,413);assert.equal(calls,0);
 const response=await send("{}");assert.deepEqual(await response.json(),{ok:true,result:{confirmed:true}});assert.equal(response.headers.get("access-control-allow-origin"),origin);assert.equal(response.headers.get("cache-control"),"no-store");
 const bad=await send("bad");assert.equal(bad.status,409);assert.deepEqual(await bad.json(),{ok:false,code:"CONFLICT"});assert.equal(calls,2);
});
