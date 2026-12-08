import test from "node:test";
import assert from "node:assert/strict";
import {createWorkspaceAdminService} from "../server/workspace/workspace-admin-service.mjs";
import {createServiceTrustedWorkspaceExecutor,createSyntheticTrustedWorkspaceExecutor} from "../js/workspace/application/trusted-workspace-executor.js";
import {createServiceFirestoreWorkspaceSession,createFirestoreWorkspaceSession} from "../js/workspace/application/firestore-workspace-session.js";

test("server composition defaults to unavailable without touching identity or database",async()=>{
 let calls=0;const service=createWorkspaceAdminService({verifyIdToken:()=>calls++,db:{runTransaction:()=>calls++}});
 await assert.rejects(service.dispatch("Bearer a.b.c","{}"),e=>e.code==="READ_ONLY");assert.equal(calls,0);
 assert.throws(()=>createWorkspaceAdminService({enabled:true}));
});
test("new service ports do not relax the existing isolated adapter guards",()=>{
 assert.throws(()=>createSyntheticTrustedWorkspaceExecutor({synthetic:false}));
 assert.throws(()=>createFirestoreWorkspaceSession({emulatorOnly:false}));
 assert.throws(()=>createServiceTrustedWorkspaceExecutor({serverOnly:true,authorize:()=>({}),runTransaction:()=>{},allocateCheckpointId:()=>""}));
 assert.throws(()=>createServiceFirestoreWorkspaceSession({serverOnly:true,actor:{uid:"alice",emailVerified:true}}));
});
