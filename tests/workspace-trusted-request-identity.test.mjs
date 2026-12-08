import test from "node:test";
import assert from "node:assert/strict";
import {createTrustedRequestIdentity} from "../js/workspace/application/trusted-request-identity.js";
const projectId="demo-workspace-identity",now=1700000000000,sec=now/1000;
const header="Bearer abc.def.ghi";
const claims=(extra={})=>({uid:"alice",sub:"alice",aud:projectId,iss:"https://securetoken.google.com/"+projectId,email_verified:true,auth_time:sec-100,iat:sec-10,exp:sec+100,firebase:{sign_in_provider:"password"},...extra});
const identity=(verifyIdToken,clock=()=>now)=>createTrustedRequestIdentity({projectId,verifyIdToken,now:clock});
const denied=error=>error.code==="UNAUTHENTICATED"&&error.message==="No se pudo verificar la sesión.";
test("trusted request identity derives owner from verifier and demands revocation check",async()=>{
 const calls=[],service=identity(async(...args)=>{calls.push(args);return claims({email:"private@example.test",admin:true});});
 const actor=await service.verify(header);
 assert.deepEqual(calls,[["abc.def.ghi",true]]);
 assert.deepEqual(actor,{uid:"alice",emailVerified:true,revocationChecked:true,authTime:now-100000,expiresAt:now+100000});
 assert.equal(Object.isFrozen(actor),true);
});
test("malformed credential never invokes verifier",async()=>{
 let calls=0;const service=identity(async()=>{calls++;return claims();});
 for(const value of [null,{},["Bearer abc.def.ghi"],"abc.def.ghi","Bearer abc.def.ghi\n","Bearer abc.def.ghi, Bearer j.k.l","Bearer "+"a".repeat(8192)+".b.c"])await assert.rejects(service.verify(value),denied);
 assert.equal(calls,0);
});
test("claim mismatches, unverified identities and foreign tenants fail closed",async()=>{
 for(const extra of [{uid:"bob"},{sub:"bob"},{aud:"other"},{iss:"https://securetoken.google.com/other"},{email_verified:false},{email_verified:"true"},{uid:"a/b",sub:"a/b"},{uid:"__proto__",sub:"__proto__"},{firebase:{tenant:"other"}},{firebase:null}]){
  await assert.rejects(identity(async()=>claims(extra)).verify(header),denied);
 }
});
test("expired, malformed and future timestamps are denied after verification",async()=>{
 for(const extra of [{exp:sec},{exp:sec-1},{iat:sec+31},{auth_time:sec},{exp:"1700000100"},{auth_time:-1},{exp:Number.MAX_SAFE_INTEGER}]){
  await assert.rejects(identity(async()=>claims(extra)).verify(header),denied);
 }
 let finish;let clock=now;const service=identity(()=>new Promise(resolve=>finish=resolve),()=>clock);
 const pending=service.verify(header);clock+=100000;finish(claims());await assert.rejects(pending,denied);
});
test("revoked/disabled verifier errors cannot disclose provider diagnostics",async()=>{
 for(const error of [new Error("auth/id-token-revoked: private payload"),new Error("auth/user-disabled"),new Error("service unavailable")]){
  await assert.rejects(identity(async()=>{throw error;}).verify(header),denied);
 }
 assert.throws(()=>createTrustedRequestIdentity({projectId,verifyIdToken:null}));
});
