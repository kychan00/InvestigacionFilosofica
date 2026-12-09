import test from "node:test";
import assert from "node:assert/strict";
import { createOverlayCoordinator, restoreFocus } from "../js/shared/ui/overlay.js";
import { createDialog, createConfirmDialog } from "../js/shared/ui/dialog.js";
import { createDrawer } from "../js/shared/ui/drawer.js";
import { createSplitPane, resolveSplitLayout } from "../js/shared/ui/split-pane.js";

// Native dialog and layout are approximated only; real browser gate remains.
function fixture() {
  const doc = {};
  function style() { const m = new Map(); return {getPropertyValue:k=>m.get(k)?.[0]||"",getPropertyPriority:k=>m.get(k)?.[1]||"",setProperty:(k,v,p="")=>m.set(k,[v,p]),removeProperty:k=>m.delete(k)}; }
  class Node extends EventTarget {
    constructor(tag) { super(); this.tag=tag; this.ownerDocument=doc; this.attrs=new Map(); this.children=[]; this.style=style(); this.className=""; this.hidden=false; this.disabled=false; this.open=false; this.isConnected=true; }
    setAttribute(k,v) {this.attrs.set(k,String(v)); if(k==="hidden")this.hidden=true;}
    removeAttribute(k){this.attrs.delete(k);}
    appendChild(n){this.children.push(n);n.parent=this;return n;}
    replaceChildren(...nodes){for(const n of this.children)n.parent=null;this.children=[];for(const n of nodes)this.appendChild(n);}
    contains(n){return n===this||this.children.some(c=>c.contains(n));}
    remove(){this.isConnected=false;if(this.parent)this.parent.children=this.parent.children.filter(c=>c!==this);}
    focus(){if(this.isConnected&&!this.disabled)doc.activeElement=this;}
    showModal(){this.open=true;}
    close(){this.open=false;}
  }
  doc.createElement=t=>new Node(t);
  doc.createTextNode=t=>Object.assign(new Node("#text"),{textContent:t});
  doc.documentElement=new Node("html");
  doc.activeElement=new Node("button");
  return doc;
}
test("overlay exclusivity and original scroll style are preserved",()=>{
  const doc=fixture(), c=createOverlayCoordinator(doc);
  doc.documentElement.style.setProperty("overflow","scroll","important");
  const a=c.acquire({}); assert.ok(a); assert.equal(c.acquire({}),null);
  assert.equal(doc.documentElement.style.getPropertyValue("overflow"),"hidden");
  assert.equal(a(),true); assert.equal(a(),false);
  assert.equal(doc.documentElement.style.getPropertyValue("overflow"),"scroll");
  assert.equal(doc.documentElement.style.getPropertyPriority("overflow"),"important");
});
test("dialog vetoes Escape, prevents stacking, restores focus and can reopen",()=>{
  const doc=fixture(), coordinator=createOverlayCoordinator(doc), origin=doc.activeElement;
  const a=createDialog({coordinator,title:"Nota",onRequestClose:()=>false},doc);
  const b=createDialog({coordinator,title:"Otra"},doc);
  assert.equal(a.open(),true); assert.equal(b.open(),false);
  const event=new Event("cancel",{cancelable:true}); a.element.dispatchEvent(event);
  assert.equal(event.defaultPrevented,true); assert.equal(a.isOpen,true);
  a.update({onRequestClose:()=>true});
  assert.equal(a.requestClose("escape"),true); assert.equal(doc.activeElement,origin);
  assert.equal(b.open(),true); b.destroy(); assert.equal(coordinator.busy,false);
  a.destroy();
});
test("failed native open releases lease and permits retry",()=>{
  const doc=fixture(), coordinator=createOverlayCoordinator(doc);
  const a=createDialog({coordinator,title:"Prueba"},doc);
  a.element.showModal=()=>{throw new Error("fixture");};
  assert.throws(()=>a.open(),/fixture/); assert.equal(coordinator.busy,false);
  a.element.showModal=()=>{a.element.open=true;};
  assert.equal(a.open(),true); a.destroy();
  assert.equal(doc.documentElement.style.getPropertyValue("overflow"),"");
});
test("late native close does not release a reopened dialog",()=>{
  const doc=fixture(), coordinator=createOverlayCoordinator(doc);
  const a=createDialog({coordinator,title:"Nota"},doc);
  a.open(); a.close(); a.open();
  a.element.dispatchEvent(new Event("close"));
  assert.equal(a.isOpen,true); assert.equal(coordinator.busy,true);
  a.destroy();
});
test("confirmation uses cancel focus and does not imply success",()=>{
  const doc=fixture(), coordinator=createOverlayCoordinator(doc); let n=0;
  const a=createConfirmDialog({coordinator,title:"Eliminar",dangerous:true,onConfirm:()=>n++},doc);
  a.open(); const actions=a.element.children[2].children[0];
  assert.equal(doc.activeElement,actions.children[0]);
  actions.children[1].dispatchEvent(new Event("click"));
  assert.equal(n,1); assert.equal(a.isOpen,true);
  a.update({busy:true}); assert.equal(a.requestClose(),false);
  actions.children[1].dispatchEvent(new Event("click")); assert.equal(n,1);
  a.close(); a.destroy();
});
test("drawer does not steal focus or acquire modal lock",()=>{
  const doc=fixture(), c=createOverlayCoordinator(doc), origin=doc.activeElement;
  const a=createDrawer({title:"Fuentes"},doc);
  a.open(); assert.equal(doc.activeElement,origin); assert.equal(c.busy,false);
  a.close(); a.open({focus:true}); assert.notEqual(doc.activeElement,origin);
  a.close(); assert.equal(doc.activeElement,origin); a.destroy();
});
test("split layout uses actual width and preserves both slot identities",()=>{
  const doc=fixture(), main=doc.createElement("p"), side=doc.createElement("aside");
  assert.equal(resolveSplitLayout(815),"stacked"); assert.equal(resolveSplitLayout(816),"split");
  const a=createSplitPane({main,side},doc);
  assert.equal(a.measure(900),"split"); assert.equal(a.measure(390),"stacked");
  assert.equal(a.main.children[0],main); assert.equal(a.side.children[0],side);
  a.update({sideVisible:false}); assert.equal(a.layout,"single"); assert.equal(a.side.hidden,true);
  a.destroy();
});
test("focus fallback when original trigger disappeared",()=>{
  const doc=fixture(), origin=doc.activeElement, fallback=doc.createElement("button");
  origin.remove(); assert.equal(restoreFocus(origin,fallback),true); assert.equal(doc.activeElement,fallback);
});
