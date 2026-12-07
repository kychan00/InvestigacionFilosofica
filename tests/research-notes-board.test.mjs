import test from "node:test";
import assert from "node:assert/strict";
import { boardPosition,boardZoom,zoomAnchor,layoutBoard,boardExtent,CARD_WIDTH,CARD_HEIGHT } from "../js/research-notes-board-model.js";
import {readFileSync} from "node:fs";
const notes=[{id:"a",source:{workId:"one"}},{id:"b",source:{workId:"two"}},{id:"c",source:{workId:"one"}}];
test("board coordinates are finite, bounded, and independent of viewport",()=>{
 assert.deepEqual(boardPosition({x:-20,y:100001}),{x:0,y:100000});
 assert.throws(()=>boardPosition({x:Infinity,y:1}));assert.throws(()=>boardPosition({x:"2",y:1}));
 assert.equal(boardZoom(99),2.5);assert.equal(boardZoom(.01),.35);
 assert.deepEqual(zoomAnchor({left:100,top:100},{x:50,y:50},1,2),{left:250,top:250});
});
test("automatic layout is deterministic, saved positions survive and defaults avoid collisions",()=>{
 const saved=new Map([["a",{x:24,y:24}]]);
 const p=layoutBoard(notes,saved);
 assert.deepEqual(p.get("a"),{x:24,y:24});
 assert.deepEqual([...layoutBoard([...notes].reverse(),saved)],[...p]);
 for(const [id,a] of p)for(const [other,b] of p)if(id!==other)assert.ok(Math.abs(a.x-b.x)>=CARD_WIDTH||Math.abs(a.y-b.y)>=CARD_HEIGHT);
 assert.ok(boardExtent(p).width>=p.get("b").x+CARD_WIDTH);
});
test("position storage is private and note deletion removes its coordinates",()=>{
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 const store=read("js/research-notes-store.js"),adapter=read("js/research-notes-board.js"),controller=read("js/research-notes-board-view.js");
 assert.match(store,/tx\.delete\(doc\(db,\.\.\.path,"noteBoards",noteDocumentId\(noteId\)\)\)/);
 assert.match(store,/scope\(uid,projectId\)/);assert.match(store,/tx\.get\(refFor\(path,id\)\)/);
 assert.match(adapter,/subscribeBoard:subscribeResearchBoard/);assert.match(adapter,/savePosition:saveResearchBoardPosition/);
 assert.match(controller,/await savePosition\(/);assert.match(controller,/token!==revision/);
 assert.doesNotMatch(controller,/innerHTML|localStorage|fetch\(/);assert.doesNotMatch(adapter,/innerHTML|localStorage|fetch\(/);
 assert.match(read("perfil.html"),/data-notes-layout="board"/);
});
