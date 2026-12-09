import test from "node:test";
import assert from "node:assert/strict";
import {createProfileWorkspaceLifetime} from "../js/workspace/application/profile-workspace-lifetime.js";
function setup(overrides={}){
 const alice={uid:"alice",emailVerified:true},bob={uid:"bob",emailVerified:true};
 let user=alice,clock=1000,sequence=0,created=[],destroyed=[],timers=new Map();
 const token=(u,expiry=10000)=>({claims:{sub:u.uid,email_verified:true},expirationTime:new Date(expiry).toISOString()});
 const factory=({ownerUid,signal})=>{let mounted=false;const c={ownerUid,signal,get mounted(){return mounted;},mount(){mounted=true;return true;},destroy(){mounted=false;destroyed.push(ownerUid);}};created.push(c);return c;};
 const opts={enabled:true,getCurrentUser:()=>user,verify:async u=>token(u),createComposition:factory,target:{},now:()=>clock,schedule:(fn)=>{timers.set(++sequence,fn);return sequence;},cancel:id=>timers.delete(id),...overrides};
 const life=createProfileWorkspaceLifetime(opts);
 return {life,alice,bob,created,destroyed,token,factory,setUser:u=>user=u,tick:t=>{clock=t;for(const [id,fn] of [...timers]){timers.delete(id);fn();}},timers};
}
test("disabled or unconfigured profile does not verify or load the shell",async()=>{
 for(const override of [{enabled:false},{createComposition:null}]){
  const {life,alice}=setup({...override,verify:()=>{throw Error("unexpected verify");}});
  assert.equal(life.configured,false);assert.equal(await life.sync(alice),false);assert.equal(life.current,null);
 }
});
test("verified token must match current owner, verified claim and expiry",async()=>{
 for(const claims of [{sub:"bob",email_verified:true},{sub:"alice",email_verified:false},{email_verified:true}]){
  const {life,alice,created}=setup({verify:async()=>({claims,expirationTime:new Date(10000).toISOString()})});
  assert.equal(await life.sync(alice),false);assert.equal(created.length,0);
 }
 const s=setup({verify:async u=>({claims:{sub:u.uid,email_verified:true},expirationTime:new Date(999).toISOString()})});
 assert.equal(await s.life.sync(s.alice),false);
});
test("account switch ignores delayed verification and retires previous shell",async()=>{
 let release;const s=setup({verify:u=>u.uid==="alice"?new Promise(resolve=>release=resolve):Promise.resolve({claims:{sub:u.uid,email_verified:true},expirationTime:new Date(10000).toISOString()})});
 const first=s.life.sync(s.alice);s.setUser(s.bob);
 assert.equal(await s.life.sync(s.bob),true);release(s.token(s.alice));
 assert.equal(await first,false);assert.equal(await s.life.sync(s.alice),false);assert.deepEqual(s.created.map(c=>c.ownerUid),["bob"]);
 assert.equal(s.life.current.ownerUid,"bob");s.life.retire();assert.equal(s.created[0].signal.aborted,true);assert.deepEqual(s.destroyed,["bob"]);assert.equal(s.life.current,null);
});
test("late composition after logout is disposed without mounting",async()=>{
 let release,entered;const ready=new Promise(resolve=>entered=resolve);
 const s=setup({createComposition:ctx=>new Promise(resolve=>{release=()=>resolve(s.factory(ctx));entered();})});
 const pending=s.life.sync(s.alice);await ready;s.setUser(null);s.life.retire();release();
 assert.equal(await pending,false);assert.equal(s.created[0].mounted,false);assert.equal(s.created[0].signal.aborted,true);assert.deepEqual(s.destroyed,["alice"]);assert.equal(s.life.current,null);
});
test("same-account token renewal preserves the editor; expiry retires it",async()=>{
 const s=setup();assert.equal(await s.life.sync(s.alice),true);const first=s.life.current;
 assert.equal(await s.life.sync(s.alice),true);assert.equal(s.life.current,first);assert.equal(first.signal.aborted,false);assert.deepEqual(s.destroyed,[]);
 s.tick(10000);assert.equal(s.life.current,null);assert.equal(first.signal.aborted,true);assert.deepEqual(s.destroyed,["alice"]);assert.equal(s.timers.size,0);
});

test("expiry cancels an unresolved composition factory before it can mount",async()=>{
 let release,entered,ctx;const ready=new Promise(resolve=>entered=resolve);
 const s=setup({createComposition:c=>new Promise(resolve=>{ctx=c;release=()=>resolve(s.factory(c));entered();})});
 const pending=s.life.sync(s.alice);await ready;s.tick(10000);
 assert.equal(ctx.signal.aborted,true);release();assert.equal(await pending,false);
 assert.equal(s.created[0].mounted,false);assert.deepEqual(s.destroyed,["alice"]);assert.equal(s.life.current,null);
});

test("failed same-account token renewal retires the mounted composition",async()=>{
 let count=0;const s=setup({verify:async u=>({claims:{sub:u.uid,email_verified:++count===1},expirationTime:new Date(10000).toISOString()})});
 assert.equal(await s.life.sync(s.alice),true);const first=s.life.current;
 assert.equal(await s.life.sync(s.alice),false);assert.equal(first.signal.aborted,true);assert.equal(s.life.current,null);
});
