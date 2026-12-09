import test from "node:test";
import assert from "node:assert/strict";
import {execFileSync} from "node:child_process";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";

// Source-level tripwire, not a proof of absence of arbitrary writers.
// Check tracked first-party runtime and non-QA scripts, including direct
// Firebase REST references. No SDK, credentials, network or file mutations.
const root=fileURLToPath(new URL("../",import.meta.url));
const tracked=()=>execFileSync("git",["ls-files","-z"],{cwd:root,maxBuffer:16*1024*1024}).toString("utf8").split("\0").filter(Boolean);
const included=p=>/\.(?:m?js|cjs|ts|tsx|py|sh|html|yml|yaml)$/.test(p)&&
 !/^(?:tests|vendor|assets|data|benchmark|scripts\/qa)\//.test(p);
const directSdk=/(?:["'](?:firebase\/firestore(?:\/[^"']*)?|firebase-admin(?:\/[^"']*)?|@google-cloud\/firestore(?:\/[^"']*)?)["']|https:\/\/www\.gstatic\.com\/firebasejs\/[^\s"']+\/firebase-firestore\.js|\b(?:import|from)\s+(?:firebase_admin|google\.cloud\.firestore)\b|firestore\.googleapis\.com\/v1(?:beta1)?\/)/;
const profileReader="js/workspace/application/profile-firebase-reader.js";
const serverBootstrap="server/workspace/workspace-bootstrap.mjs";
const reviewed=new Set(["js/firebase-client.js","js/user-data.js","js/research-notes-store.js",profileReader,serverBootstrap,"js/workspace/application/spark-firestore-adapter.js"]);
test("direct first-party Firestore SDK or REST access stays in reviewed runtime adapters",()=>{
 const found=tracked().filter(included).filter(p=>directSdk.test(readFileSync(root+p,"utf8")));
 assert.deepEqual(found.filter(p=>!reviewed.has(p)),[],"New direct Firestore access requires writer and lifecycle review");
 for(const p of reviewed)assert.ok(found.includes(p),"Reviewed adapter disappeared or changed: "+p);
});

test("profile Firestore adapter remains restricted to reviewed named read imports",()=>{
 const source=readFileSync(root+profileReader,"utf8");
 const imports=source.match(/^import .*firebase-firestore\.js";$/gm)??[];
 assert.deepEqual(imports,['import {collection,doc,getDocFromServer,getDocsFromServer,limit,query} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";']);
 assert.doesNotMatch(source,/\b(?:setDoc|addDoc|updateDoc|deleteDoc|writeBatch|runTransaction|onSnapshot|firebase-admin|XMLHttpRequest|fetch)\b/);
});

test("Admin SDK bootstrap is outside browser code and uses ambient credentials and verified tokens",()=>{
 const source=readFileSync(root+serverBootstrap,"utf8");
 assert.match(source,/credential:applicationDefault\(\)/);
 assert.match(source,/auth\.verifyIdToken\(token,checkRevoked\)/);
 assert.doesNotMatch(source,/\b(?:cert|privateKey|serviceAccount)\b/);
 assert.doesNotMatch(readFileSync(root+profileReader,"utf8"),/server\/workspace|firebase-admin/);
});

test("Spark writer is a narrow owner-bound SDK adapter, not a server dependency",()=>{
 const source=readFileSync(root+"js/workspace/application/spark-firestore-adapter.js","utf8");
 assert.match(source,/runTransaction\(db,/);
 assert.match(source,/allowed\(w.path,"document"\)/);
 assert.doesNotMatch(source,/firebase-admin|XMLHttpRequest|\bfetch\b|deleteDoc|writeBatch|onSnapshot/);
 assert.doesNotMatch(readFileSync(root+profileReader,"utf8"),/workspace-remote-session|WORKSPACE_SERVICE_ENDPOINT/);
});
