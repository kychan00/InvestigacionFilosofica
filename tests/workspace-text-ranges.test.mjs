import test from "node:test";
import assert from "node:assert/strict";
import {toggleTextMark,replaceTextSegments,segmentText} from "../js/workspace/domain/text-ranges.js";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {createNativeEditorSession} from "../js/workspace/application/native-editor-session.js";
const d=()=>createBlockDocument({pageId:"p",scope:{scopeKind:"personal"}});
const bold={type:"bold"},italic={type:"italic"};
test("mark a middle selection without changing the text, then remove",()=>{
 const a=toggleTextMark([{text:"abcde"}],1,4,bold);
 assert.deepEqual(a,[{text:"a"},{text:"bcd",marks:[bold]},{text:"e"}]);
 assert.deepEqual(toggleTextMark(a,1,4,bold),[{text:"abcde"}]);
});
test("overlapping marks preserve other runs and coalesce equivalent sets",()=>{
 const a=toggleTextMark([{text:"ab",marks:[bold]},{text:"cd"}],1,3,italic);
 assert.deepEqual(a,[{text:"a",marks:[bold]},{text:"b",marks:[bold,italic]},{text:"c",marks:[italic]},{text:"d"}]);
});
test("selection may not cut a surrogate pair or supported grapheme",()=>{
 assert.throws(()=>toggleTextMark([{text:"A🙂B"}],1,2,bold));
 if(typeof Intl.Segmenter==="function")assert.throws(()=>toggleTextMark([{text:"e\u0301"}],0,1,bold));
});
test("subscript and superscript are mutually exclusive",()=>{
 assert.deepEqual(toggleTextMark([{text:"2",marks:[{type:"subscript"},bold]}],0,1,{type:"superscript"}),[{text:"2",marks:[bold,{type:"superscript"}]}]);
});
test("native replacement preserves marks outside selected range",()=>{
 const a=[{text:"aa",marks:[bold]},{text:"aa"}];
 assert.deepEqual(replaceTextSegments(a,"axaa",{old:"aaaa",start:1,end:2}),[{text:"ax",marks:[bold]},{text:"aa"}]);
 assert.throws(()=>replaceTextSegments(a,"aaa"));
});
test("insertion inherits within a mark but not at the outer boundary",()=>{
 const a=[{text:"ab",marks:[bold]},{text:"c"}];
 assert.deepEqual(replaceTextSegments(a,"axb c".replace(" ",""),{old:"abc",start:1,end:1}),[{text:"axb",marks:[bold]},{text:"c"}]);
 assert.deepEqual(replaceTextSegments(a,"abxc",{old:"abc",start:2,end:2}),[{text:"ab",marks:[bold]},{text:"xc"}]);
});
test("mixed replacement is rejected, explicit deletion keeps remaining content",()=>{
 const a=[{text:"ab",marks:[bold]},{text:"cd"}];
 assert.throws(()=>replaceTextSegments(a,"axd",{old:"abcd",start:1,end:3}));
 assert.deepEqual(replaceTextSegments(a,"ad",{old:"abcd",start:1,end:3}),[{text:"a",marks:[bold]},{text:"d"}]);
});
test("backward deletion uses captured cursor rather than ambiguous text",()=>{
 const a=[{text:"a",marks:[bold]},{text:"a"}];
 assert.deepEqual(replaceTextSegments(a,"a",{old:"aa",start:1,end:1,inputType:"deleteContentBackward"}),[{text:"a"}]);
});
test("mark and rich text edit share model history; unsafe URL is rejected",()=>{
 const m=d();m.insert({id:"a",payload:{content:[{text:"abc"}]}});const s=createNativeEditorSession(m);
 assert.throws(()=>s.format("a",0,2,{type:"link",href:"javascript:alert(1)"}));assert.equal(s.canUndo,false);
 s.format("a",0,2,bold);s.stage("a","axbc",{old:"abc",start:1,end:1});s.commit("a");
 assert.equal(segmentText(m.get("a").payload.content),"axbc");s.undo();assert.equal(s.value("a"),"abc");
 s.undo();assert.deepEqual(JSON.parse(JSON.stringify(m.get("a").payload.content)),[{text:"abc"}]);
});
test("slash conversion preserves identity, supports undo and never converts other text",()=>{
 const m=d();m.insert({id:"a",payload:{content:[{text:"/"}]}});const s=createNativeEditorSession(m);
 s.structural(()=>m.convertSlash("a","heading"));assert.equal(m.get("a").type,"heading");assert.equal(m.get("a").id,"a");
 s.undo();assert.equal(s.value("a"),"/");assert.equal(m.get("a").type,"paragraph");
 s.redo();assert.equal(m.get("a").type,"heading");assert.throws(()=>m.convertSlash("a","todo"));
});
test("slash conversion cannot invent citations or discard semantic roles",()=>{
 const m=d();m.insert({id:"a",payload:{content:[{text:"/"}],semanticRole:"reflection"}});
 assert.throws(()=>m.convertSlash("a","heading"));
 m.insert({id:"b",payload:{content:[{text:"/"}]}});assert.throws(()=>m.convertSlash("b","citationRef"));
 assert.equal(m.get("b").payload.content[0].text,"/");
});
