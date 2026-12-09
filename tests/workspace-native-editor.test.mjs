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
test("rich text is editable with explicit range; nested blocks and references remain read-only",()=>{
 const d=make();d.insert({id:"rich",payload:{content:[{text:"a",marks:[{type:"bold"}]}]}});
 d.insert({id:"list",type:"list",payload:{kind:"ordered",items:[{content:[{text:"a"}],children:[{content:[]}]}]}});
 d.insert({id:"ref",type:"workRef",payload:{ref:{kind:"workLibrary",scopeKind:"library",id:"fictitious"}}});
 const s=createNativeEditorSession(d),before=d.snapshot();
 assert.equal(editableText(d.get("rich")),"a");
 s.stage("rich","x");assert.throws(()=>s.commit("rich"));s.clearDraft("rich");
 for(const b of before.filter(b=>b.id!=="rich")){assert.equal(editableText(b),null);assert.throws(()=>s.stage(b.id,"x"));}
 assert.deepEqual(d.snapshot(),before);
});
test("plain clipboard text stays literal and list kind is preserved",()=>{
 const d=make();d.insert({id:"l",type:"list",payload:{kind:"ordered",items:[{content:[]}]}});
 const s=createNativeEditorSession(d);s.stage("l","<img onerror=alert(1)>\nsegundo");s.commit("l");
 assert.equal(d.get("l").payload.kind,"ordered");assert.equal(d.get("l").payload.items[0].content[0].text,"<img onerror=alert(1)>");
});
test("structural actions share chronological text history",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);s.stage("a","A");s.commit("a");assert.equal(s.canUndo,true);
 s.structural(()=>d.duplicate("a","b"));assert.equal(s.canUndo,true);assert.deepEqual(d.active().map(b=>b.id),["a","b"]);
 s.undo();assert.deepEqual(d.active().map(b=>b.id),["a"]);s.undo();assert.equal(s.value("a"),"Inicio");
 s.redo();s.redo();assert.deepEqual(d.active().map(b=>b.id),["a","b"]);
});
test("unknown version locks session without mutation",()=>{
 const d=createBlockDocument({pageId:"p",scope:{scopeKind:"personal"},initial:[{id:"future",pageId:"p",rank:1,revision:1,schemaVersion:1,status:"active",type:"future",typeVersion:2,payload:{x:1}}]});
 const s=createNativeEditorSession(d);assert.throws(()=>s.stage("future","x"));assert.equal(d.get("future").payload.x,1);
});

test("split and join undo preserve identity and advance revisions",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);
 s.structural(()=>d.splitParagraph("a","b",3));const firstRev=d.get("a").revision,secondRev=d.get("b").revision;
 s.undo();assert.equal(s.value("a"),"Inicio");assert.equal(d.get("b"),null);assert.ok(d.get("a").revision>firstRev);
 s.redo();assert.equal(s.value("a"),"Ini");assert.equal(s.value("b"),"cio");assert.ok(d.get("b").revision>secondRev);
 s.structural(()=>d.joinParagraphs("a","b"));assert.equal(d.get("b").status,"trashed");
 s.undo();assert.deepEqual(d.active().map(b=>b.id),["a","b"]);assert.equal(s.value("b"),"cio");
 s.redo();assert.equal(s.value("a"),"Inicio");assert.equal(d.get("b").status,"trashed");
});
test("reorder trash and restore are reversible in order",()=>{
 const d=make();seed(d);seed(d,"b");const s=createNativeEditorSession(d);
 s.structural(()=>d.move("b","a"));s.structural(()=>d.trash("b"));s.structural(()=>d.restore("b"));
 s.undo();assert.equal(d.get("b").status,"trashed");s.undo();assert.deepEqual(d.active().map(b=>b.id),["b","a"]);
 s.undo();assert.deepEqual(d.active().map(b=>b.id),["a","b"]);
 s.redo();assert.deepEqual(d.active().map(b=>b.id),["b","a"]);
});
test("atomic citation survives duplicate undo redo without mutable evidence",()=>{
 const d=make(),s=createNativeEditorSession(d);
 const payload={literal:"Texto ficticio",sourceRef:{kind:"workLibrary",scopeKind:"library",id:"fake"},edition:{title:"Edición ficticia"},locator:{kind:"page",value:"7"}};
 s.structural(()=>d.insert({id:"c",type:"citationRef",payload}));s.structural(()=>d.duplicate("c","copy"));
 const copy=d.get("copy");s.undo();assert.equal(d.get("copy"),null);s.redo();
 assert.deepEqual(d.get("copy").payload,copy.payload);assert.ok(d.get("copy").revision>copy.revision);
 assert.throws(()=>d.update("copy",payload));
});
test("divergent edit clears redo and issued IDs cannot be reused",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);
 s.structural(()=>d.duplicate("a","b"));s.undo();assert.equal(s.canRedo,true);
 assert.throws(()=>s.structural(()=>d.duplicate("a","b")));assert.equal(s.canRedo,true);
 s.stage("a","Otra idea");s.commit("a");assert.equal(s.canRedo,false);assert.equal(d.get("b"),null);
});
test("invalid draft blocks undo and failed operations preserve history",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);
 s.stage("a","A");s.commit("a");const before=d.snapshot();
 assert.throws(()=>s.structural(()=>d.move("a","missing")));assert.deepEqual(d.snapshot(),before);
 s.stage("a","漢".repeat(12000));assert.throws(()=>s.commit("a"));assert.throws(()=>s.undo());assert.equal(s.canUndo,false);
 s.stage("a","A");s.commit("a");assert.equal(s.canUndo,true);s.undo();assert.equal(s.value("a"),"Inicio");
});
test("bounded local history retains fifty recent small changes",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);
 for(let i=0;i<55;i++){s.stage("a",String(i));s.commit("a");}
 for(let i=0;i<50;i++)assert.ok(s.undo());
 assert.equal(s.canUndo,false);assert.equal(s.value("a"),"4");
 assert.ok(s.redo());assert.equal(s.value("a"),"5");
});
test("todo state and text use the same history across remounts",()=>{
 const d=make();d.insert({id:"t",type:"todo"});const s=createNativeEditorSession(d);
 s.stage("t","Leer");s.commit("t");s.structural(()=>d.update("t",{...d.get("t").payload,checked:true}));
 const reopened=createNativeEditorSession(d);reopened.undo();assert.equal(d.get("t").payload.checked,false);assert.equal(reopened.value("t"),"Leer");
 reopened.undo();assert.equal(reopened.value("t"),"");reopened.redo();reopened.redo();assert.equal(d.get("t").payload.checked,true);
});

test("remembered selection and direction belong to one document instance",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);
 assert.equal(s.rememberView("a",{start:1,end:4,direction:"backward",scrollTop:20}),true);
 assert.deepEqual(createNativeEditorSession(d).restoreView(),{id:"a",start:1,end:4,direction:"backward",scrollTop:20,revision:1});
 const other=make();seed(other);assert.equal(createNativeEditorSession(other).restoreView(),null);
});
test("selection is invalidated after canonical revision or archive changes",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);s.rememberView("a",{start:0,end:3});
 d.update("a",{content:[{text:"Nuevo"}]});assert.equal(s.restoreView(),null);
 s.rememberView("a",{start:0,end:3});d.trash("a");assert.equal(s.restoreView(),null);
});
test("selection inside rejected draft can be recovered after remount",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);s.stage("a","漢".repeat(12000));assert.throws(()=>s.commit("a"));
 s.rememberView("a",{start:100,end:120});assert.equal(createNativeEditorSession(d).restoreView().end,120);
 assert.deepEqual(s.pendingIds(),["a"]);s.clearDraft("a");assert.equal(s.restoreView(),null);assert.equal(s.value("a"),"Inicio");
});
test("a stale draft cannot overwrite a changed canonical revision",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);s.stage("a","Borrador");
 d.update("a",{content:[{text:"Cambio externo"}]});s.stage("a","Borrador ampliado");assert.throws(()=>s.commit("a"));
 assert.equal(s.value("a"),"Borrador ampliado");assert.equal(d.get("a").payload.content[0].text,"Cambio externo");
});
test("plain paste is one canonical transaction and normalizes line endings",()=>{
 const d=make();seed(d);const s=createNativeEditorSession(d);
 assert.equal(s.paste("a",0,6,"<script>\r\nÉtica"),14);assert.equal(s.value("a"),"<script>\nÉtica");
 s.undo();assert.equal(s.value("a"),"Inicio");s.redo();assert.equal(s.value("a"),"<script>\nÉtica");
});
test("plain paste inside marked run preserves original marks",()=>{
 const d=make();d.insert({id:"a",payload:{content:[{text:"abc",marks:[{type:"bold"}]},{text:"def"}]}});const s=createNativeEditorSession(d);
 s.paste("a",1,2,"🙂");assert.equal(s.value("a"),"a🙂cdef");assert.equal(d.get("a").payload.content[0].marks[0].type,"bold");
});
test("ambiguous mixed paste retains candidate draft without mutation",()=>{
 const d=make();d.insert({id:"a",payload:{content:[{text:"ab",marks:[{type:"bold"}]},{text:"cd"}]}});const s=createNativeEditorSession(d);
 assert.throws(()=>s.paste("a",1,3,"X"));assert.equal(s.value("a"),"aXd");assert.equal(d.get("a").payload.content[0].text,"ab");
 assert.throws(()=>s.paste("a",0,1,"Y"));s.clearDraft("a");assert.equal(s.value("a"),"abcd");
});
test("empty clipboard and surrogate boundary do not mutate canonical content",()=>{
 const d=make();d.insert({id:"a",payload:{content:[{text:"A🙂B"}]}});const s=createNativeEditorSession(d);
 assert.equal(s.paste("a",0,1,""),null);assert.throws(()=>s.paste("a",2,2,"x"));assert.equal(s.value("a"),"A🙂B");assert.equal(s.canUndo,false);
});
