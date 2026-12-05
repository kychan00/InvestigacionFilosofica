import test from "node:test";
import assert from "node:assert/strict";
import { createButton, createIconButton } from "../js/shared/ui/button.js";
import { createPanel, createCard } from "../js/shared/ui/panel.js";
import { createStateView } from "../js/shared/ui/state-view.js";
import { createField, createSearchField } from "../js/shared/ui/field.js";

function fixtureDocument() {
  const doc = {};
  class Node extends EventTarget {
    constructor(tag) { super(); this.tag = tag; this.ownerDocument = doc; this.attrs = new Map(); this.children = []; this.textContent = ""; this.className = ""; this.hidden = false; this.disabled = false; this.value = ""; }
    setAttribute(k,v) { this.attrs.set(k,String(v)); if(k === "hidden" || k === "disabled") this[k] = true; }
    removeAttribute(k) { this.attrs.delete(k); if(k === "hidden" || k === "disabled") this[k] = false; }
    appendChild(n) { this.children.push(n); n.parent = this; return n; }
    replaceChildren(...nodes) { for(const n of this.children) n.parent = null; this.children = []; for(const n of nodes) this.appendChild(n); }
    remove() { if(this.parent) this.parent.children = this.parent.children.filter(n => n !== this); this.parent = null; }
  }
  doc.createElement = tag => new Node(tag);
  doc.createTextNode = text => Object.assign(new Node("#text"), {textContent:text});
  return doc;
}

test("button updates in place, busy disables action, destroy removes listener", () => {
  const doc = fixtureDocument(); let n = 0;
  const b = createButton({label:"Abrir", onPress:()=>n++},doc);
  const root = b.element;
  root.dispatchEvent(new Event("click"));
  b.update({busy:true});
  root.dispatchEvent(new Event("click"));
  assert.equal(root.attrs.get("aria-busy"),"true");
  b.update({busy:false,onPress:()=>n+=10});
  root.dispatchEvent(new Event("click"));
  assert.equal(n,11);
  assert.equal(b.element,root);
  b.destroy(); b.destroy();
  root.dispatchEvent(new Event("click"));
  assert.equal(n,11);
});

test("icon button retains accessible name and rejects missing icon", () => {
  const doc = fixtureDocument();
  assert.throws(()=>createIconButton({label:"Cerrar"},doc));
  const b = createIconButton({label:"Cerrar",icon:"×"},doc);
  assert.equal(b.element.attrs.get("aria-label"),"Cerrar");
  assert.equal(b.element.children[1].hidden,true);
  b.update({label:"Volver"});
  assert.equal(b.element.children[1].hidden,true);
  b.destroy();
});

test("card and panel share slots; header update preserves body node", () => {
  const doc = fixtureDocument();
  const content = doc.createElement("p");
  const p = createCard({title:"Nota",content},doc);
  const q = createPanel({title:"Otra"},doc);
  p.update({title:"Nueva nota"});
  assert.equal(p.body.children[0],content);
  assert.match(p.element.className,/--card/);
  assert.equal(q.body.children.length,0);
  p.destroy(); q.destroy();
  assert.equal(p.body.children.length,0);
});

test("state retry is contextual, loading and ready never claim a save", () => {
  const doc = fixtureDocument(); let n=0;
  const s = createStateView({state:"error",onRetry:()=>n++},doc);
  const retry=s.element.children[1];
  retry.dispatchEvent(new Event("click"));
  s.update({state:"loading"});
  assert.equal(retry.hidden,true);
  retry.dispatchEvent(new Event("click"));
  s.update({state:"ready"});
  assert.equal(s.element.hidden,true);
  assert.equal(n,1);
  s.destroy();
});

test("field keeps identity, links errors, preserves input during unrelated update", () => {
  const doc=fixtureDocument(); const values=[];
  const f=createField({id:"note-title",label:"Título",value:"Inicial",onChange:v=>values.push(v)},doc);
  f.input.value="Borrador";
  f.input.dispatchEvent(new Event("input"));
  f.update({error:"Revisar"});
  assert.equal(f.input.value,"Borrador");
  assert.equal(f.input.attrs.get("aria-describedby"),"note-title-help");
  assert.equal(f.input.attrs.get("aria-invalid"),"true");
  assert.deepEqual(values,["Borrador"]);
  f.update({error:"",value:"Confirmado"});
  assert.equal(f.input.value,"Confirmado");
  assert.equal(f.input.attrs.has("aria-describedby"),false);
  assert.throws(()=>f.update({id:"different"}));
  f.destroy();
  assert.equal(f.input.value,"");
});

test("search uses native search type and IME does not emit intermediate text", () => {
  const doc=fixtureDocument(); const values=[];
  const f=createSearchField({id:"source-search",label:"Buscar",onChange:v=>values.push(v)},doc);
  assert.equal(f.input.attrs.get("type"),"search");
  f.input.dispatchEvent(new Event("compositionstart"));
  f.input.value="漢";
  f.input.dispatchEvent(new Event("input"));
  f.update({value:"Old"});
  assert.equal(f.input.value,"漢");
  f.input.dispatchEvent(new Event("compositionend"));
  assert.deepEqual(values,["漢"]);
  f.destroy();
});

test("unchanged toolbar refresh preserves label and icon text nodes", () => {
  const doc=fixtureDocument(); const b=createButton({label:"Acciones del bloque",icon:"+"},doc);
  for(const node of b.element.children.slice(0,2)){
    let text=node.textContent,writes=0;
    Object.defineProperty(node,"textContent",{get:()=>text,set:value=>{writes++;text=value;}});
    b.update({disabled:false});b.update({disabled:false});
    assert.equal(writes,0);
  }
  b.update({label:"Otro bloque",icon:"−"});
  assert.equal(b.element.children[1].textContent,"Otro bloque");
  assert.equal(b.element.children[0].textContent,"−");
  b.destroy();
});
