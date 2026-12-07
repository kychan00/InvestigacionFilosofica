import test from "node:test";
import assert from "node:assert/strict";
import {filterReadingRows} from "../js/workspace/application/reading-filter.js";
const rows=[
 {title:"Ontología ficticia",state:{role:"primary",status:"reading"}},
 {title:"Comentario crítico",state:{role:"secondary",status:"toRead"}},
 {title:"Fenomenología",state:{role:null,status:null}}
];
test("reading search normalizes accents and combines independent filters",()=>{
 assert.deepEqual(filterReadingRows(rows,{query:"ONTOLOGIA ficticia",role:"primary",status:"reading"}).rows,[rows[0]]);
 assert.equal(filterReadingRows(rows,{query:"ontologia",role:"secondary"}).total,0);
});
test("unclassified and undefined are distinct from all",()=>{
 assert.equal(filterReadingRows(rows).total,3);
 assert.deepEqual(filterReadingRows(rows,{role:"unset",status:"unset"}).rows,[rows[2]]);
});
test("pagination clamps the last page after filtering without changing rows",()=>{
 const all=Array.from({length:45},(_,i)=>({title:"Lectura "+i,state:{role:null,status:null}}));
 const first=filterReadingRows(all),second=filterReadingRows(all,{offset:first.nextOffset}),last=filterReadingRows(all,{offset:second.nextOffset});
 assert.equal(last.rows.length,5);assert.equal(last.nextOffset,null);assert.equal(last.previousOffset,20);
 assert.deepEqual([...first.rows,...second.rows,...last.rows],all);
 assert.equal(filterReadingRows(all,{query:"Lectura 44",offset:40}).offset,0);
});
test("invalid filters and limits fail before rendering",()=>{
 for(const options of [{role:"fake"},{status:"fake"},{offset:-1},{limit:51},{query:"x".repeat(241)}])assert.throws(()=>filterReadingRows(rows,options),{code:"INVALID"});
});

test("nonaligned offsets normalize to a page boundary without overlap",()=>{
 const all=Array.from({length:45},(_,i)=>({title:"Lectura "+i,state:{role:null,status:null}}));
 const middle=filterReadingRows(all,{offset:23});assert.equal(middle.offset,20);assert.equal(middle.previousOffset,0);assert.equal(middle.nextOffset,40);
 assert.equal(middle.rows[0],all[20]);
});
