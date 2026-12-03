import test from "node:test";
import assert from "node:assert/strict";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {createNativeEditorSession,editableText} from "../js/workspace/application/native-editor-session.js";
const make=()=>createBlockDocument({pageId:"p",scope:{scopeKind:"personal"}});
const seed=(d,id="a")=>d.insert({id,payload:{content:[{text:"Inicio"}]}});
test("native session preserves identity and Unicode, undo and redo",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);
 s.stage("a","Fenomenología 🙂 漢");s.commit("a");assert.equal(d.get("a").id,"a");assert.equal(s.value("a"),"Fenomenología 🙂 漢");
 s.undo();assert.equal(s.value("a"),"Inicio");s.redo();assert.equal(s.value("a"),"Fenomenología 🙂 漢");
});
test("pending draft survives view recreation and rejected size",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d),large="漢".repeat(12000);
 s.stage("a",large);assert.throws(()=>s.commit("a"));assert.equal(d.get("a").payload.content[0].text,"Inicio");
 assert.equal(createNativeEditorSession(d).value("a"),large);assert.throws(()=>s.structural(()=>d.trash("a")));
 s.stage("a","corregido");s.commit("a");assert.equal(s.pending,0);
});
test("stage during IME is separate from canonical commit",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);s.stage("a","é");
 assert.equal(d.get("a").payload.content[0].text,"Inicio");s.commit("a");assert.equal(s.value("a"),"é");
});
test("rich and nested blocks and academic references remain unmodified",()=>{
 const d=make();d.insert({id:"rich",payload:{content:[{text:"a",marks:[{type:"bold"}]}]}});
 d.insert({id:"list",type:"list",payload:{kind:"ordered",items:[{content:[{text:"a"}],children:[{content:[]}]}]}});
 d.insert({id:"ref",type:"workRef",payload:{ref:{kind:"workLibrary",scopeKind:"library",id:"fictitious"}}});
 const s=createNativeEditorSession(d),before=d.snapshot();
 for(const b of before){assert.equal(editableText(b),null);assert.throws(()=>s.stage(b.id,"x"));}
 assert.deepEqual(d.snapshot(),before);
});
test("plain clipboard text stays literal and list kind is preserved",()=>{
 const d=make();d.insert({id:"l",type:"list",payload:{kind:"ordered",items:[{content:[]}]}});
 const s=createNativeEditorSession(d);s.stage("l","<img onerror=alert(1)>\nsegundo");s.commit("l");
 assert.equal(d.get("l").payload.kind,"ordered");assert.equal(d.get("l").payload.items[0].content[0].text,"<img onerror=alert(1)>");
});
test("structural actions use existing model and reset text history",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);s.stage("a","A");s.commit("a");assert.equal(s.canUndo,true);
 s.structural(()=>d.duplicate("a","b"));assert.equal(s.canUndo,false);assert.deepEqual(d.active().map(b=>b.id),["a","b"]);
});
test("unknown version locks session without mutation",()=>{
 const d=createBlockDocument({pageId:"p",scope:{scopeKind:"personal"},initial:[{id:"future",pageId:"p",rank:1,revision:1,schemaVersion:1,status:"active",type:"future",typeVersion:2,payload:{x:1}}]});
 const s=createNativeEditorSession(d);assert.throws(()=>s.stage("future","x"));assert.equal(d.get("future").payload.x,1);
});
