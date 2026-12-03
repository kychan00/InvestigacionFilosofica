import test from "node:test";
import assert from "node:assert/strict";
import {resolvePageEditor,canSwitchPageEditor} from "../js/workspace/components/page-editor-switcher.js";
test("rich only when explicitly injected and supported",()=>{assert.equal(resolvePageEditor({richAvailable:true}),"rich");assert.equal(resolvePageEditor({}),"native");});
test("unknown versions always use read-only native projection",()=>{assert.equal(resolvePageEditor({richAvailable:true,readOnly:true}),"native");});
test("native preference remains honored",()=>{assert.equal(resolvePageEditor({richAvailable:true,preferred:"native"}),"native");});
test("pending native draft forces native recovery even with rich preference",()=>{assert.equal(resolvePageEditor({richAvailable:true,nativePending:true}),"native");});
test("switch requires suspendable editor and no native draft",()=>{assert.equal(canSwitchPageEditor({suspendable:true}),true);assert.equal(canSwitchPageEditor({suspendable:false}),false);assert.equal(canSwitchPageEditor({suspendable:true,nativePending:true}),false);});
