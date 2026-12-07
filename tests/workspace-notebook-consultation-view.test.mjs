import test from "node:test";
import assert from "node:assert/strict";
import {createElement} from "../js/shared/dom/elements.js";
import {createNotebookConsultationView,createAuthorizedNotebookConsultationView,updateNotebookConsultationView,updateAuthorizedNotebookConsultationView} from "../js/workspace/components/notebook-consultation-view.js";

function fixtureDocument(){
 const doc={};
 doc.createElement=tag=>({tag,ownerDocument:doc,children:[],textContent:"",className:"",attrs:new Map(),
  setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},
  appendChild(n){this.children.push(n);return n;},append(...nodes){nodes.forEach(n=>this.appendChild(n));},
  replaceChildren(...nodes){this.children=nodes;}
 });
 doc.createTextNode=text=>({ownerDocument:doc,textContent:text});
 return doc;
}
const literal="<img src=x onerror=alert(1)> · λόγος";
const item=(synthetic,kind="note")=>({synthetic,kind,readOnly:true,title:"Nota QA",status:"Solo lectura",body:literal,details:[{label:"Obra",value:"Obra ficticia"}],notices:[]});
test("historical citation uses an inert semantic quote and definition list",()=>{
 const doc=fixtureDocument(),article=createNotebookConsultationView(item(true,"historicalCitation"),doc);
 assert.equal(article.tag,"article");
 assert.equal(article.children[2].tag,"blockquote");
 assert.equal(article.children[2].textContent,literal);
 const list=article.children[3];assert.equal(list.tag,"dl");
 assert.deepEqual(list.children.map(n=>[n.tag,n.textContent]),[["dt","Obra"],["dd","Obra ficticia"]]);
 assert.throws(()=>createElement("script",{},doc));
 assert.throws(()=>createElement("blockquote",{attrs:{onclick:"x"}},doc));
});
test("authorized note renders actual text and details without inserting markup",()=>{
 const article=createAuthorizedNotebookConsultationView(item(false),fixtureDocument());
 assert.equal(article.children[2].tag,"p");assert.equal(article.children[2].textContent,literal);
 assert.equal(article.children[3].children[1].textContent,"Obra ficticia");
 assert.equal(article.attrs.get("aria-label"),"Contenido de consulta");
});
test("refresh retains article identity and removes previous visible content",()=>{
 for(const synthetic of [true,false]){
  const create=synthetic?createNotebookConsultationView:createAuthorizedNotebookConsultationView;
  const update=synthetic?updateNotebookConsultationView:updateAuthorizedNotebookConsultationView;
  const article=create(item(synthetic),fixtureDocument());
  const old=article.children[2];assert.equal(update(article,{...item(synthetic),body:"",details:[],notices:["No disponible"]}),article);
  assert.equal(article.children.includes(old),false);
  assert.equal(article.children.some(n=>n.textContent===literal),false);
 }
});
test("synthetic and authorized renderers reject the other authority",()=>{
 const doc=fixtureDocument();
 assert.throws(()=>createAuthorizedNotebookConsultationView(item(true),doc));
 assert.throws(()=>createNotebookConsultationView(item(false),doc));
});
