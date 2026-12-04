import test from "node:test";
import assert from "node:assert/strict";
import {readClipboard} from "../js/workspace/application/clipboard-policy.js";
// Fake inert nodes exercise the traversal; browser parsing/network requires the separate smoke.
const text=nodeValue=>({nodeType:3,nodeValue});
const tag=(tagName,childNodes=[],href=null)=>({nodeType:1,tagName,childNodes,getAttribute:k=>k==="href"?href:null});
const doc=nodes=>({createElement(name){assert.equal(name,"template");return {content:{childNodes:nodes,replaceChildren(){}},set innerHTML(value){assert.equal(typeof value,"string");}};}});
const run=(nodes,plain)=>readClipboard({html:"fixture",plain},doc(nodes));
test("plain clipboard normalizes CRLF and keeps literal HTML as text",()=>{const p=readClipboard({plain:"<img>\r\nÉtica"},null);assert.equal(p.segments[0].text,"<img>\nÉtica");});
test("nested marks preserve exact verified text",()=>{const p=run([tag("STRONG",[text("É"),tag("EM",[text("tica")])])],"Ética");assert.equal(p.mode,"rich");assert.deepEqual(p.segments.map(s=>s.marks.map(m=>m.type)),[["bold"],["bold","italic"]]);});
test("unsupported active tag falls back to verified plain text",()=>{const p=run([tag("SCRIPT",[text("evil()")]),tag("B",[text("A")])],"A");assert.equal(p.mode,"plain");assert.equal(p.segments[0].text,"A");});
test("unsafe href is dropped but label preserved",()=>{const p=run([tag("A",[text("A")],"javascript:alert(1)")],"A");assert.equal(p.mode,"rich");assert.equal(p.segments[0].marks,undefined);});
test("safe link preserved as canonical mark only",()=>{const p=run([tag("A",[text("A")],"https://example.invalid")],"A");assert.equal(p.segments[0].marks[0].href,"https://example.invalid");});
test("text mismatch cannot lose clipboard characters",()=>{const p=run([tag("B",[text("A")])],"A B");assert.equal(p.mode,"plain");assert.equal(p.segments[0].text,"A B");});
test("block boundaries and breaks become literal newlines",()=>{const p=run([tag("P",[text("A")]),tag("P",[text("B"),tag("BR"),text("C")])],"A\nB\nC");assert.equal(p.mode,"rich");assert.equal(p.segments.map(s=>s.text).join(""),"A\nB\nC");});
test("HTML only not interpreted as verified text",()=>{assert.equal(run([tag("B",[text("A")])],"").mode,"none");});
test("force plain skips parser",()=>{assert.equal(readClipboard({plain:"A",html:"<b>A</b>",forcePlain:true},null).mode,"plain");});
test("oversize clipboard never truncates",()=>{assert.throws(()=>readClipboard({plain:"x".repeat(300000)},null));assert.throws(()=>readClipboard({plain:"漢".repeat(12000)},null));});
