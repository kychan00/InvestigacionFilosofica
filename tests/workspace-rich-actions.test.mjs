import test from "node:test";
import assert from "node:assert/strict";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {richBlockContext,structuralFocusTarget} from "../js/workspace/application/rich-editor-actions.js";
import {createRichEditorController} from "../js/workspace/application/rich-editor-controller.js";
const make=()=>{const d=createBlockDocument({pageId:"p",scope:{scopeKind:"personal"}});d.insert({id:"a",payload:{content:[{text:"/"}]}});d.insert({id:"b"});d.insert({id:"c",type:"divider"});return d;};
test("block actions are scoped to a single selected identity",()=>{const d=make();const a=richBlockContext(d,{anchorId:"a",headId:"a"});assert.equal(a.id,"a");assert.equal(a.canUp,false);assert.equal(a.canJoin,true);assert.equal(a.beforeId,"b");assert.equal(a.downBeforeId,"c");assert.equal(a.canConvertSlash,true);});
test("multi-block selection cannot trigger arbitrary block actions",()=>{const d=make();const c=richBlockContext(d,{anchorId:"a",headId:"b"});assert.equal(c.id,null);assert.equal(c.canJoin,false);assert.equal(c.canDown,false);assert.equal(c.beforeId,null);});
test("last block can move up, but not down or join",()=>{const d=make();const c=richBlockContext(d,{anchorId:"c",headId:"c"});assert.equal(c.canUp,true);assert.equal(c.upBeforeId,"b");assert.equal(c.canDown,false);assert.equal(c.canJoin,false);});
test("archive invalidates stale selection identity",()=>{const d=make();d.trash("a");assert.equal(richBlockContext(d,{anchorId:"a",headId:"a"}).id,null);});
test("slash conversion via rich command preserves ID and is undoable",()=>{const d=make(),c=createRichEditorController({model:d,allocateId:()=>"new"});c.command({kind:"convertSlash",id:"a",type:"heading"});assert.equal(d.get("a").type,"heading");c.command({kind:"undo"});assert.equal(d.get("a").payload.content[0].text,"/");assert.throws(()=>c.command({kind:"convertSlash",id:"a",type:"citationRef"}));});
test("contextual join restores the exact original left paragraph boundary",()=>{
  const d=make();d.update("a",{content:[{text:"a😀"},{text:"b",marks:[{type:"bold"}]}]});
  const before=d.snapshot();const c=richBlockContext(d,{anchorId:"a",headId:"a"});
  assert.equal(c.joinOffset,4);d.joinParagraphs("a","b");
  assert.deepEqual(structuralFocusTarget(before,d.active(),{kind:"join",id:"a",followingId:"b"}),{id:"a",offset:4});
});
test("structural focus uses confirmed new identity and deterministic archived neighbour",()=>{
  const d=make();const before=d.snapshot();d.trash("b");
  assert.deepEqual(structuralFocusTarget(before,d.active(),{kind:"archive",id:"b"}),{id:"c",offset:0});
  d.trash("c");assert.deepEqual(structuralFocusTarget(before,d.active(),{kind:"archive",id:"c"}),{id:"a",offset:0});
  d.insert({id:"new"});
  assert.deepEqual(structuralFocusTarget(before,d.active(),{kind:"duplicate",id:"a",newId:"new"}),{id:"new",offset:0});
  assert.equal(structuralFocusTarget(before,d.active(),{kind:"move",id:"missing"}),null);
});
