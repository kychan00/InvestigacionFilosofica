import test from "node:test";
import assert from "node:assert/strict";
import {assertProfileReadPath,createProfileResearchReader,PROFILE_READ_LIMIT} from "../js/workspace/application/profile-research-reader.js";
function setup({readCollection,readDocument}={}){
 const controller=new AbortController(),calls=[];let current=true;
 const reader=createProfileResearchReader({ownerUid:"alice",signal:controller.signal,isCurrent:()=>current,
 readCollection:async(path,count)=>{calls.push([path,count]);return readCollection?readCollection(path,count):path.at(-1)==="projects"?[{id:"p",title:"Investigación"}]:[{id:"w",title:"Obra"}];},
 readDocument:async path=>{calls.push([path]);return readDocument?readDocument(path):{id:"p",status:"active"};}});
 return {reader,controller,calls,retire:()=>current=false};
}
test("canonical project, library and assignment queries are bounded and owner scoped",async()=>{
 const {reader,calls}=setup();await reader.listProjects();
 assert.equal((await reader.list("library",null)).items[0].title,"Obra");
 assert.equal((await reader.list("works","p")).items[0].title,"Obra");
 assert.deepEqual(calls,[[["users","alice","projects"],101],[["users","alice","library"],101],[["users","alice","projects","p"]],[["users","alice","projects","p","works"],101],[["users","alice","projects","p"]]]);
 await assert.rejects(reader.list("notes","foreign"));assert.equal(calls.length,5);
});
test("bounded results signal partial inventory without silently expanding reads",async()=>{
 const {reader}=setup({readCollection:()=>Array.from({length:PROFILE_READ_LIMIT+1},(_,i)=>({id:"p"+i,title:"Proyecto"}))});
 const data=await reader.listProjects();assert.equal(data.items.length,100);assert.equal(data.limited,true);await assert.rejects(reader.list("notes","p100"));
});
test("note literal and captured source preserved and unsupported format not fabricated",async()=>{
 const {reader}=setup({readCollection:path=>path.at(-1)==="projects"?[{id:"p",title:"Proyecto"}]:[
 {id:"n",schemaVersion:1,type:"quote",title:"Cita",body:"  Texto literal\nsegunda línea ",source:{title:"Edición original"},locator:{type:"page",value:"42"},edition:{label:"Edición consultada",translator:"Traductor"}},
 {id:"old",schemaVersion:2,body:"No mostrar"}]});
 await reader.listProjects();const data=await reader.list("notes","p");assert.equal(data.items[0].body,"  Texto literal\nsegunda línea ");assert.equal(data.items[0].source,"Edición original");assert.equal(data.items[1].unavailable,true);assert.equal(data.items[1].body,undefined);
});
test("deleting or disappeared root denies scoped content before and after query",async()=>{
 let n=0;const {reader}=setup({readDocument:()=>++n===1?{id:"p",status:"active"}:null});await reader.listProjects();await assert.rejects(reader.list("notes","p"));
 const s=setup({readDocument:()=>({id:"p",purging:true})});await s.reader.listProjects();await assert.rejects(s.reader.list("works","p"));assert.equal(s.calls.length,2);
});
test("late server read cannot deliver content to retired account or view",async()=>{
 let release;const s=setup({readCollection:()=>new Promise(resolve=>release=resolve)});const pending=s.reader.listProjects();s.retire();release([{id:"p",title:"Private"}]);await assert.rejects(pending);
 const t=setup();await t.reader.listProjects();const view=new AbortController();view.abort();await assert.rejects(t.reader.list("notes","p",view.signal));assert.equal(t.calls.length,1);
});

test("SDK read perimeter denies foreign owners, arbitrary collections, point reads and unbounded queries",()=>{
 const check=(path,kind,count)=>assertProfileReadPath("alice",path,kind,count);
 for(const name of ["projects","library"])assert.doesNotThrow(()=>check(["users","alice",name],"collection",101));
 for(const name of ["works","notes"])assert.doesNotThrow(()=>check(["users","alice","projects","p",name],"collection",101));
 assert.doesNotThrow(()=>check(["users","alice","projects","p"],"document"));
 for(const args of [
  [["users","bob","projects"],"collection",101],
  [["users","alice","workBibliographies"],"collection",101],
  [["users","alice","projects","p","blocks"],"collection",101],
  [["users","alice","projects","p/q","notes"],"collection",101],
  [["users","alice","library","w"],"document"],
  [["users","alice","projects"],"collection",1000],
  [["users","alice","projects"],"collection",undefined],
  [["users","alice","projects","p"],"write"]
 ])assert.throws(()=>check(...args));
});
