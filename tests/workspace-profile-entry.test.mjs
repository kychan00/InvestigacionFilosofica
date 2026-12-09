import test from "node:test";
import assert from "node:assert/strict";
import {WORKSPACE_PROFILE_ENABLED,WORKSPACE_PROFILE_ROUTE as route,canExposeWorkspaceProfile,resolveWorkspaceProfilePanel} from "../js/workspace/navigation/profile-entry.js";
const panels=["resumen","proyectos","biblioteca","autores","mi-perfil",route];
const alice={uid:"alice",emailVerified:true},ready={mounted:true,ownerUid:"alice"};
test("released profile Workspace is enabled but admission remains closed unless explicitly enabled for a verified owner",()=>{
 assert.equal(WORKSPACE_PROFILE_ENABLED,true);
 assert.equal(canExposeWorkspaceProfile({enabled:WORKSPACE_PROFILE_ENABLED,user:alice,composition:ready}),true);
 assert.equal(canExposeWorkspaceProfile({user:alice,composition:ready}),false);
 assert.equal(resolveWorkspaceProfilePanel(route,panels), "resumen");
});
test("profile Workspace cannot be exposed by flag alone or to unverified, missing or different accounts",()=>{
 for(const user of [null,{uid:"alice",emailVerified:false},{uid:"bob",emailVerified:true},{uid:"",emailVerified:true}]){
  assert.equal(canExposeWorkspaceProfile({enabled:true,user,composition:ready}),false);
 }
 for(const composition of [null,{mounted:false,ownerUid:"alice"},{mounted:true,ownerUid:"bob"}]){
  assert.equal(canExposeWorkspaceProfile({enabled:true,user:alice,composition}),false);
 }
 assert.equal(canExposeWorkspaceProfile({enabled:"true",user:alice,composition:ready}),false);
 assert.equal(canExposeWorkspaceProfile({enabled:true,user:alice,composition:ready}),true);
});
test("reserved Workspace route cannot bypass admission; legacy routes and fallback remain unchanged",()=>{
 for(const p of panels.filter(x=>x!==route))assert.equal(resolveWorkspaceProfilePanel(p,panels,false),p);
 assert.equal(resolveWorkspaceProfilePanel("unknown",panels,true),"resumen");
 assert.equal(resolveWorkspaceProfilePanel(route,panels,"true"),"resumen");
 assert.equal(resolveWorkspaceProfilePanel(route,panels,true),route);
 assert.equal(resolveWorkspaceProfilePanel(route,["resumen"],true),"resumen");
});
