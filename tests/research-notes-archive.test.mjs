import test from "node:test";
import assert from "node:assert/strict";
import {selectProjectNotes,groupProjectNotes} from "../js/research-notes-archive.js";
import {readFileSync} from "node:fs";
const works=[{id:"a",subprojectId:"c"},{id:"b"}];
const notes=[{id:"1",type:"quote",source:{workId:"a",title:"Estética",authors:[{name:"García"}],year:2020},body:"Negación",locator:{value:"45"},tags:["arte"]},{id:"2",type:"idea",source:{workId:"b",title:"Ontología"},body:"Ser",pinned:true},{id:"3",type:"reflection",source:{workId:"gone",title:"Fuente retirada"},body:"Idea"}];
test("accent insensitive local search across title, author, body, page and tags",()=>{
 assert.deepEqual(selectProjectNotes(notes,works,{query:"garcia estetica 45 arte"}).map(n=>n.id),["1"]);
 assert.deepEqual(selectProjectNotes(notes,works,{query:"negacion"}).map(n=>n.id),["1"]);
});
test("collection, type, pinned and work filters preserve detached notes",()=>{
 assert.deepEqual(selectProjectNotes(notes,works,{collection:"c",type:"quote"}).map(n=>n.id),["1"]);
 assert.deepEqual(selectProjectNotes(notes,works,{collection:"unfiled"}).map(n=>n.id),["2"]);
 assert.deepEqual(selectProjectNotes(notes,works,{collection:"detached"}).map(n=>n.id),["3"]);
 assert.deepEqual(selectProjectNotes(notes,works,{pinned:true}).map(n=>n.id),["2"]);
 assert.deepEqual(selectProjectNotes(notes,works,{workId:"gone"}).map(n=>n.id),["3"]);
 assert.equal(selectProjectNotes(notes,works).length,3);
});
test("groups preserve source and mark detached entries without inventing metadata",()=>{
 const g=groupProjectNotes(notes,works,[{id:"c",title:"Dialéctica"}]);
 assert.equal(g[0].collection,"Dialéctica");assert.equal(g[0].authors,"García");
 assert.equal(g[2].collection,"Lectura retirada");assert.equal(g[2].title,"Fuente retirada");assert.equal(g[2].work,null);
});
test("archive is a private project tab using the same note listener and text rendering",()=>{
 const html=readFileSync(new URL("../perfil.html",import.meta.url),"utf8"),profile=readFileSync(new URL("../js/profile.js",import.meta.url),"utf8"),ctrl=readFileSync(new URL("../js/research-notes.js",import.meta.url),"utf8");
 assert.match(html,/data-project-view="notes"/);assert.match(html,/data-project-view-panel="notes"/);
 assert.match(profile,/setArchiveContext\(projectWorks,subprojects,activeSubprojectFilter,notebookWorksReady\)/);
 assert.match(ctrl,/archiveList.replaceChildren\(\)/);assert.match(ctrl,/detached&&!editingId/);
 assert.equal((ctrl.match(/unsubscribe=subscribeResearchNotes\(/g)||[]).length,1);
});
