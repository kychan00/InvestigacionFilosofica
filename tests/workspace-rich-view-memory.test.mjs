import test from "node:test";
import assert from "node:assert/strict";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {rememberRichView,restoreRichView} from "../js/workspace/application/rich-view-memory.js";
const make=()=>{const d=createBlockDocument({pageId:"p",scope:{scopeKind:"personal"}});d.insert({id:"a",payload:{content:[{text:"abc"}]}});return d;};
test("selection restores direction and is isolated by model",()=>{const d=make();assert.equal(rememberRichView(d,{type:"text",anchor:3,head:1}),true);assert.deepEqual(restoreRichView(d),{type:"text",anchor:3,head:1});assert.equal(restoreRichView(make()),null);});
test("text revision invalidates saved selection",()=>{const d=make();rememberRichView(d,{type:"text",anchor:2,head:2});d.update("a",{content:[{text:"different"}]});assert.equal(restoreRichView(d),null);});
test("structural revision invalidates saved selection",()=>{const d=make();rememberRichView(d,{type:"node",anchor:0});d.insert({id:"b",type:"divider"});assert.equal(restoreRichView(d),null);});
test("invalid engine selection does not overwrite saved selection",()=>{const d=make();rememberRichView(d,{type:"all"});assert.equal(rememberRichView(d,{type:"text",anchor:-1,head:0}),false);assert.deepEqual(restoreRichView(d),{type:"all"});});
