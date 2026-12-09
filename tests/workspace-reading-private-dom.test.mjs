import test from "node:test";
import assert from "node:assert/strict";
import {clearRetiredReadingContent} from "../js/workspace/components/reading-private-dom.js";
function node(tagName,value,children=[]){
 return {tagName,value,children,attrs:new Map([["aria-label","private"],["data-reading-id","private-id"]]),removeAttribute(k){this.attrs.delete(k);},set textContent(v){this.text=v;this.children=[];},get textContent(){return this.text??value;}};
}
test("retired reading cleanup clears retained descendants and private attributes",()=>{
 const heading=node("H3","Private title"),cell=node("DD","Private edition"),root=node("ARTICLE","",[heading,cell]);
 clearRetiredReadingContent(root);
 for(const n of [root,heading,cell]){assert.equal(n.textContent,"");assert.equal(n.attrs.size,0);assert.equal(n.children.length,0);}
});
test("retired query clears native value and can be cleared again",()=>{
 const input=node("INPUT","Private query"),root=node("SECTION","",[input]);
 clearRetiredReadingContent(root);clearRetiredReadingContent(root);
 assert.equal(input.value,"");assert.equal(input.textContent,"");
});
