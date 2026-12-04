import test from "node:test";
import assert from "node:assert/strict";
import {createPageDocuments} from "../js/workspace/application/page-documents.js";
import {createNativeEditorSession} from "../js/workspace/application/native-editor-session.js";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {createRichEditorController} from "../js/workspace/application/rich-editor-controller.js";
test("pending page draft can be queried without opening unvisited documents",()=>{const docs=createPageDocuments({scope:{scopeKind:"personal"},allocateId:()=>"unused"});const d=docs.open({id:"p",status:"active"});d.insert({id:"a"});const s=createNativeEditorSession(d);s.stage("a","pending");assert.equal(docs.hasPending(["p","missing"]),true);assert.equal(docs.hasPending(["missing"]),false);s.clearDraft("a");assert.equal(docs.hasPending(["p"]),false);});
test("explicit resync refreshes stale canonical projection without edits",()=>{const d=createBlockDocument({pageId:"p",scope:{scopeKind:"personal"}});d.insert({id:"a"});const c=createRichEditorController({model:d,allocateId:()=>"unused"});d.update("a",{content:[{text:"externo"}]});assert.equal(c.resyncCanonical().content[0].content[0].text,"externo");});
test("resync cannot discard rejected draft",()=>{const d=createBlockDocument({pageId:"p",scope:{scopeKind:"personal"}});d.insert({id:"a"});const c=createRichEditorController({model:d,allocateId:()=>"unused"});const bad=c.json();bad.content=[];assert.throws(()=>c.accept(bad));assert.throws(()=>c.resyncCanonical());assert.deepEqual(c.rejected.json,bad);});
