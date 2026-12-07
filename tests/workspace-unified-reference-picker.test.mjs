import test from "node:test";
import assert from "node:assert/strict";
import {createUnifiedReferencePicker} from "../js/workspace/components/unified-reference-picker.js";

function fixtureDocument(){
 const doc={activeElement:null};
 class Node extends EventTarget{
  constructor(tag){super();this.tag=tag;this.ownerDocument=doc;this.attrs=new Map();this.children=[];this.hidden=false;this.disabled=false;this.value="";this.textContent="";this.className="";}
  setAttribute(k,v){this.attrs.set(k,String(v));if(k==="hidden"||k==="disabled")this[k]=true;if(k==="value")this.value=String(v);}
  removeAttribute(k){this.attrs.delete(k);if(k==="hidden"||k==="disabled")this[k]=false;}
  appendChild(n){n.remove();this.children.push(n);n.parent=this;return n;}
  append(...nodes){for(const n of nodes)this.appendChild(n);}
  replaceChildren(...nodes){for(const n of [...this.children])n.remove();for(const n of nodes)this.appendChild(n);if(this.tag==="select")this.value="";}
  remove(){if(this.parent)this.parent.children=this.parent.children.filter(n=>n!==this);this.parent=null;}
  focus(){doc.activeElement=this;}
 }
 doc.createElement=tag=>new Node(tag);
 doc.createTextNode=text=>Object.assign(new Node("#text"),{textContent:text});
 return doc;
}
function setup({synthetic=false,search,onSelect}={}){
 const doc=fixtureDocument();
 const result={entries:[{key:"note:n",title:"Nota privada QA",detail:"Obra QA",preview:"Literal QA",action:synthetic?"link":"inspect"}],total:1,nextOffset:null,issues:[]};
 let picker,calls=0;
 const catalog={identity:{synthetic},search(args){calls++;return search?search({picker,args,result,calls}):result;}};
 picker=createUnifiedReferencePicker({catalog,onSelect:key=>onSelect?.(picker,key),onCancel(){}},doc);
 const [,field,category,status,,target,detail,,actions]=picker.element.children;
 return {doc,picker,input:field.children[1],category,status,target,detail,choose:actions.children[0],calls:()=>calls};
}
function assertCleared(f){
 assert.equal(f.picker.element.hidden,true);
 assert.equal(f.target.children.length,0);
 assert.equal(f.input.value,"");
 assert.equal(f.status.textContent,"");
 assert.equal(f.detail.textContent,"");
 assert.equal(f.choose.disabled,true);
}
test("authorized search cannot publish a result returned after synchronous revocation",()=>{
 const f=setup({search:({picker,result})=>{picker.close();return result;}});
 assert.equal(f.picker.open(),false);assertCleared(f);assert.equal(f.doc.activeElement,null);
 f.picker.destroy();
});
test("authorized search cannot publish an error after synchronous revocation",()=>{
 const f=setup({search:({picker})=>{picker.close();throw Error("private");}});
 assert.equal(f.picker.open(),false);assertCleared(f);f.picker.destroy();
});
test("selection failure cannot repopulate retired authorized picker",()=>{
 const f=setup({onSelect:picker=>{picker.close();throw Error("private");}});
 assert.equal(f.picker.open(),true);f.target.value="note:n";f.target.dispatchEvent(new Event("change"));
 assert.equal(f.choose.disabled,false);f.choose.dispatchEvent(new Event("click"));
 assertCleared(f);assert.equal(f.calls(),1);f.picker.destroy();
});
test("authorized close scrubs composing search and late events even when preserve requested",()=>{
 const f=setup();assert.equal(f.picker.open(),true);
 f.input.dispatchEvent(new Event("compositionstart"));f.input.value="Consulta privada";
 f.picker.close({preserve:true});assertCleared(f);
 f.input.value="Evento tardío";f.input.dispatchEvent(new Event("compositionend"));assertCleared(f);
 f.input.value="Otro evento";f.input.dispatchEvent(new Event("input"));assertCleared(f);
 assert.equal(f.calls(),1);f.picker.destroy();
});
test("synthetic citation review can still preserve the selected result",()=>{
 const f=setup({synthetic:true});assert.equal(f.picker.open(),true);
 f.target.value="note:n";f.target.dispatchEvent(new Event("change"));f.picker.close({preserve:true});
 assert.equal(f.target.value,"note:n");assert.equal(f.picker.open({reset:false}),true);
 assert.equal(f.target.value,"note:n");assert.equal(f.detail.textContent,"Nota privada QA\nObra QA\nLiteral QA");f.picker.destroy();
});
