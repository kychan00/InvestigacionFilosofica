import test from "node:test";
import assert from "node:assert/strict";
import { createOverlayCoordinator } from "../js/shared/ui/overlay.js";
import { createPresentationHost } from "../js/shared/ui/presentation-host.js";

function fixture() {
  const doc={};
  class Node extends EventTarget {
    constructor(tag){super();this.tag=tag;this.ownerDocument=doc;this.parent=null;this.children=[];this.attrs=new Map();this.hidden=false;this.disabled=false;this.open=false;this.value="";this.className="";this.textContent="";const m=new Map();this.style={getPropertyValue:k=>m.get(k)?.[0]||"",getPropertyPriority:k=>m.get(k)?.[1]||"",setProperty:(k,v,p="")=>m.set(k,[v,p]),removeProperty:k=>m.delete(k)};}
    get isConnected(){return this===doc.documentElement||Boolean(this.parent?.isConnected);}
    setAttribute(k,v){this.attrs.set(k,String(v));if(k==="hidden")this.hidden=true;}
    removeAttribute(k){this.attrs.delete(k);}
    appendChild(n){n.remove();this.children.push(n);n.parent=this;return n;}
    replaceChildren(...nodes){for(const n of [...this.children])n.remove();for(const n of nodes)this.appendChild(n);}
    remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
    contains(n){return n===this||this.children.some(c=>c.contains(n));}
    focus(){if(this.isConnected&&!this.disabled)doc.activeElement=this;}
    showModal(){this.open=true;}
    close(){this.open=false;}
  }
  doc.createElement=t=>new Node(t);
  doc.createTextNode=t=>Object.assign(new Node("#text"),{textContent:t});
  doc.documentElement=new Node("html");
  const main=doc.createElement("main"),inlineSlot=doc.createElement("div"),opener=doc.createElement("button");
  main.appendChild(opener);main.appendChild(inlineSlot);
  const coordinator=createOverlayCoordinator(doc);
  const host=createPresentationHost({main,inlineSlot,coordinator,fallbackFocus:opener},doc);
  doc.documentElement.appendChild(host.element);opener.focus();host.measure(1000);
  const node=doc.createElement("textarea");node.value="Borrador de prueba";
  const item={id:"synthetic-1",title:"Nota",node,readOnly:true,supportedModes:["inline","side","modal","full"],defaultMode:"inline"};
  return {doc,host,node,item,coordinator,inlineSlot,main,opener};
}
test("four modes move one node and preserve draft value",()=>{
  const {host,node,item,inlineSlot,coordinator}=fixture();
  assert.equal(host.open(item),true);assert.equal(inlineSlot.contains(node),true);
  for(const mode of ["side","modal","full","inline"]){
    assert.equal(host.changeMode(mode),true);
    assert.equal(host.state.id,item.id);assert.equal(host.state.effectiveMode,mode);
    assert.equal(node.value,"Borrador de prueba");assert.equal(coordinator.busy,mode==="modal");
  }
  assert.equal(host.requestClose(),true);assert.equal(node.isConnected,false);host.destroy();
});
test("compact fallback reverses on resize while main is retained",()=>{
  const {host,item,node,main}=fixture();
  host.measure(390);assert.equal(host.open(item,"side"),true);
  assert.deepEqual(host.state,{id:item.id,requestedMode:"side",effectiveMode:"full"});
  host.measure(1000);assert.equal(host.state.effectiveMode,"side");
  assert.equal(main.isConnected,true);assert.equal(node.isConnected,true);host.destroy();
});
test("dirty guard vetoes mode and close without detaching content",()=>{
  const {host,item,node}=fixture();
  let allowed=false;
  assert.equal(host.open({...item,readOnly:false,canSuspend:()=>allowed}),true);
  assert.equal(host.changeMode("modal"),false);assert.equal(host.requestClose(),false);
  assert.equal(node.isConnected,true);assert.equal(host.state.effectiveMode,"inline");
  allowed=true;assert.equal(host.changeMode("modal"),true);assert.equal(host.requestClose(),true);host.destroy();
});
test("native open failure keeps current surface and releases lock",()=>{
  const {host,item,node,coordinator,inlineSlot}=fixture();host.open(item);
  const dialog=host.element.children.find(n=>n.tag==="dialog");
  dialog.showModal=()=>{throw new Error("fixture");};
  assert.equal(host.changeMode("modal"),false);assert.equal(host.state.effectiveMode,"inline");
  assert.equal(inlineSlot.contains(node),true);assert.equal(coordinator.busy,false);host.destroy();
});
test("repeated mode changes and destruction release modal lock",()=>{
  const {host,item,coordinator,node}=fixture();host.open(item);
  for(let i=0;i<50;i++){assert.equal(host.changeMode("modal"),true);assert.equal(host.changeMode("side"),true);}
  host.changeMode("modal");host.destroy();host.destroy();
  assert.equal(coordinator.busy,false);assert.equal(node.isConnected,false);
});
