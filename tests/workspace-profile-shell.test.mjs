import test from "node:test";
import assert from "node:assert/strict";
import {createProfileWorkspaceShell} from "../js/workspace/features/profile-shell.js";
function fixture(){
 const doc={};
 class Node extends EventTarget{
  constructor(tag){super();this.tag=tag;this.ownerDocument=doc;this.children=[];this.attrs=new Map();this.textContent="";this.hidden=false;this.disabled=false;this.className="";this.dataset={};this.classList={toggle(){}};}
  get isConnected(){return this===doc.root||Boolean(this.parent?.isConnected);}
  get childElementCount(){return this.children.length;}
  appendChild(n){n.remove();this.children.push(n);n.parent=this;return n;}
  append(...nodes){for(const n of nodes)this.appendChild(n);}
  replaceChildren(...nodes){for(const n of [...this.children])n.remove();this.append(...nodes);}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
  setAttribute(k,v){this.attrs.set(k,String(v));}
  getAttribute(k){return this.attrs.get(k)??null;}
  removeAttribute(k){this.attrs.delete(k);}
  focus(){doc.activeElement=this;}
 }
 doc.createElement=t=>new Node(t);doc.createTextNode=t=>Object.assign(new Node("#text"),{textContent:t});doc.root=new Node("root");
 const target=doc.createElement("section");doc.root.appendChild(target);
 return {doc,target};
}
test("profile shell admits only supplied read views and preserves project navigation",()=>{
 const {doc,target}=fixture(),controller=new AbortController(),calls=[],retired=[];
 const shell=createProfileWorkspaceShell({ownerUid:"alice",signal:controller.signal,projectIds:["p"],initialProject:"p",views:{projects(ctx){calls.push(ctx);return {element:doc.createElement("article"),destroy(){retired.push(ctx);}};}}},doc);
 assert.equal(shell.mounted,false);assert.equal(calls.length,0);
 assert.equal(shell.mount(target),true);assert.equal(shell.mount(target),false);assert.equal(shell.mounted,true);
 assert.equal(shell.navigate("library"),false);assert.equal(shell.navigate("projects","foreign"),false);assert.equal(calls.length,0);
 assert.equal(shell.navigate("projects"),true);assert.equal(calls[0].ownerUid,"alice");assert.equal(calls[0].projectId,"p");
 assert.equal(shell.back(),true);assert.equal(shell.state.route,"home");assert.equal(retired.length,1);assert.equal(calls[0].signal.aborted,true);
 shell.destroy();assert.equal(target.children.length,0);assert.equal(shell.mounted,false);
});
test("failed view creation retains previous route and hides provider error",()=>{
 const {doc,target}=fixture(),controller=new AbortController();
 const shell=createProfileWorkspaceShell({ownerUid:"alice",signal:controller.signal,views:{library(){throw Error("Private detail");}}},doc);
 assert.equal(shell.mount(target),true);assert.equal(shell.navigate("library"),false);assert.equal(shell.state.route,"home");assert.equal(shell.element.children[1].textContent,"No se pudo abrir la consulta. Vuelva a intentarlo.");
 shell.destroy();
});
test("owner lifetime abort retires mounted views, clears DOM and prevents reopening",()=>{
 const {doc,target}=fixture(),controller=new AbortController();let destroyed=0,ctx;
 const shell=createProfileWorkspaceShell({ownerUid:"alice",signal:controller.signal,views:{notebook(c){ctx=c;return {element:doc.createElement("article"),destroy(){destroyed++;}};}}},doc);
 assert.equal(shell.mount(target),true);assert.equal(shell.navigate("notebook"),true);
 controller.abort();assert.equal(destroyed,1);assert.equal(ctx.signal.aborted,true);assert.equal(shell.element.children.length,0);assert.equal(target.children.length,0);assert.equal(shell.state,null);
 assert.equal(shell.navigate("notebook"),false);assert.equal(shell.mount(target),false);shell.destroy();assert.equal(destroyed,1);
});
test("pre-revoked owner never mounts a view",()=>{
 const {doc,target}=fixture(),controller=new AbortController();controller.abort();
 const shell=createProfileWorkspaceShell({ownerUid:"alice",signal:controller.signal},doc);
 assert.equal(shell.mount(target),false);assert.equal(shell.mounted,false);assert.equal(target.children.length,0);
});

test("profile appearance follows all four themes without replacing the active view",()=>{
 const {doc,target}=fixture(),controller=new AbortController();let made=0,retired=0;
 const content=doc.createElement("article");
 const shell=createProfileWorkspaceShell({ownerUid:"alice",signal:controller.signal,appearance:{profileShell:"marginalia",theme:"dark"},views:{library(){made++;return {element:content,destroy(){retired++;}};}}},doc);
 assert.deepEqual(shell.element.dataset,{profileShell:"marginalia",theme:"dark"});
 assert.equal(shell.mount(target),true);assert.equal(shell.navigate("library"),true);
 const parent=content.parent;
 for(const profileShell of ["default","territory","marginalia","observatory"])for(const theme of ["light","dark"]){
  assert.equal(shell.setAppearance({profileShell,theme}),true);
  assert.deepEqual(shell.element.dataset,{profileShell,theme,route:"library"});
  assert.equal(content.parent,parent);assert.equal(content.isConnected,true);
  assert.equal(shell.state.route,"library");
 }
 assert.equal(made,1);assert.equal(retired,0);
 assert.equal(shell.setAppearance({profileShell:"unknown",theme:"system"}),true);
 assert.deepEqual(shell.element.dataset,{profileShell:"default",theme:"light",route:"library"});
 controller.abort();assert.equal(retired,1);assert.equal(shell.setAppearance({profileShell:"territory",theme:"dark"}),false);
 assert.deepEqual(shell.element.dataset,{profileShell:"default",theme:"light",route:"library"});
});

test("retiring a view invalidates its navigation callback before provider destruction",()=>{
 const {doc,target}=fixture(),controller=new AbortController();let attempted;
 const shell=createProfileWorkspaceShell({ownerUid:"alice",signal:controller.signal,views:{library(ctx){return {element:doc.createElement("article"),destroy(){attempted=ctx.navigate("home");assert.equal(ctx.signal.aborted,true);}};}}},doc);
 assert.equal(shell.mount(target),true);assert.equal(shell.navigate("library"),true);
 assert.equal(shell.back(),true);assert.equal(attempted,undefined);assert.equal(shell.state.route,"home");
 shell.destroy();
});

test("profile exit returns to the original profile only when the current page can close",()=>{
 const {doc,target}=fixture(),controller=new AbortController();let exits=0,dirty=true;
 const shell=createProfileWorkspaceShell({ownerUid:"alice",signal:controller.signal,onExit:()=>{exits++;},views:{pages(){return {element:doc.createElement("article"),canSuspend:()=>!dirty,destroy(){}};}}},doc);
 const find=(node,label)=>node.attrs?.get("aria-label")===label?node:node.children.map(child=>find(child,label)).find(Boolean);
 assert.equal(shell.mount(target),true);
 const exit=find(shell.element,"Volver al perfil");
 assert.ok(exit);
 exit.dispatchEvent(new Event("click"));assert.equal(exits,1);
 assert.equal(shell.navigate("pages"),true);
 exit.dispatchEvent(new Event("click"));assert.equal(exits,1);
 dirty=false;
 exit.dispatchEvent(new Event("click"));assert.equal(exits,2);
 controller.abort();
 exit.dispatchEvent(new Event("click"));assert.equal(exits,2);
});
