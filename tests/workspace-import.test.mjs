import test from "node:test";
import assert from "node:assert/strict";
import {createMemoryWorkspaceRepository} from "../js/workspace/application/memory-workspace-repository.js";
import {encodeWorkspaceBackup,decodeWorkspaceBackup} from "../js/workspace/application/workspace-backup.js";
import {planWorkspaceImport,planArchivedWorkspaceImport} from "../js/workspace/application/workspace-import.js";
const actor={uid:"A",emailVerified:true},scope={scopeKind:"project",projectId:"old"},targetScope={scopeKind:"project",projectId:"new"};
const from={kind:"workProject",...scope,id:"w"},to={kind:"workProject",...targetScope,id:"verified"};
const page=(id,parentPageId=null)=>({id,title:id,parentPageId,rank:1024,status:"active",revision:1});
const block=(id,type,payload,pageId="a")=>({id,type,payload,pageId,rank:1024,status:"active",revision:1,schemaVersion:1,typeVersion:1});
const citation={literal:"Cita ficticia",sourceRef:from,edition:{title:"Edición"},locator:{kind:"page",value:"7"}};
function setup(extra=[],override=citation){
 const repo=createMemoryWorkspaceRepository({synthetic:true,roots:[{uid:"A",scope,status:"active",workspaceVersion:1,pages:[page("a"),page("b","a")],blocks:[block("x","paragraph",{content:[{text:"original"}]}),block("link","pageRef",{ref:{kind:"page",...scope,id:"b"}}),block("q","citationRef",override),...extra]}],clock:()=>10});
 const s=repo.connect(actor,scope);
 const options=(extra={})=>{let seq=0;return {actor,targetScope,text:encodeWorkspaceBackup({scope,confirmed:s.readBackup()}),allocateId:kind=>kind+"-"+(++seq),mappings:[{from,to}],targetCatalog:[{ref:to,revisions:[]}],...extra};};
 return {repo,s,options};
}
const err=(fn,code)=>assert.throws(fn,e=>e.code===code);
test("dry run does not mutate source or create destination",()=>{const {repo,s,options}=setup(),before=s.readBackup(),p=repo.control.prepareImport(options());assert.equal(p.report.ready,true);assert.deepEqual(s.readBackup(),before);err(()=>repo.connect(actor,targetScope).readTree(),"NOT_FOUND");});
test("missing explicit external mapping blocks import without dropping citation",()=>{const {repo,s,options}=setup(),p=repo.control.prepareImport(options({mappings:[]}));assert.equal(p.report.ready,false);assert.deepEqual(p.report.unresolved[0].ref,from);err(()=>repo.control.commitImport(p),"INVALID");assert.equal(s.readPage("a").blocks.find(b=>b.id==="q").payload.literal,"Cita ficticia");});
test("mapping requires verified destination catalog",()=>{const {options}=setup();err(()=>planWorkspaceImport(options({targetCatalog:[]})),"INVALID");});
test("remap internal page links and hierarchy, preserve citation evidence",()=>{const {repo,options}=setup(),p=repo.control.prepareImport(options());const ids=new Map(p.idMap.pages),blocks=new Map(p.idMap.blocks);repo.control.commitImport(p);const dest=repo.connect(actor,targetScope),d=dest.readPage(ids.get("a"));assert.equal(dest.readPage(ids.get("b")).page.parentPageId,ids.get("a"));assert.equal(d.blocks.find(b=>b.id===blocks.get("link")).payload.ref.id,ids.get("b"));const q=d.blocks.find(b=>b.id===blocks.get("q")).payload;assert.deepEqual(JSON.parse(JSON.stringify(q.sourceRef)),to);assert.equal(q.literal,citation.literal);assert.equal(q.locator.value,"7");});
test("preserve history and current revisions in round trip",()=>{const {repo,s,options}=setup();s.createCheckpoint({operationId:"named",pageId:"a",blockId:"x",expectedRevision:1,label:"Primera"});s.saveBlock({operationId:"save",blockId:"x",expectedRevision:1,payload:{content:[{text:"new"}]}});const p=repo.control.prepareImport(options());repo.control.commitImport(p);const dest=repo.connect(actor,targetScope);const round=decodeWorkspaceBackup(encodeWorkspaceBackup({scope:targetScope,confirmed:dest.readBackup()}));assert.equal(round.summary.checkpoints,1);const h=round.data.confirmed.checkpoints[0];assert.equal(h.snapshot.payload.content[0].text,"original");assert.equal(round.data.confirmed.documents.flatMap(d=>d.blocks).find(b=>b.id===h.blockId).revision,2);});
test("recovery evidence remains separate and is not automatically applied",()=>{const {repo,s,options}=setup(),text=encodeWorkspaceBackup({scope,confirmed:s.readBackup(),pending:[{schemaVersion:1,pageId:"a",scope,blocks:[{blockId:"x",baseRevision:1,type:"paragraph",typeVersion:1,confirmed:{content:[{text:"original"}]},draft:{content:[{text:"draft"}]},operation:null,state:"dirty"}]}]});const p=repo.control.prepareImport(options({text})),ack=repo.control.commitImport(p);assert.equal(ack.recovery.drafts[0].draft.content[0].text,"draft");const d=repo.connect(actor,targetScope).readPage(new Map(p.idMap.pages).get("a"));assert.equal(d.blocks.find(b=>b.id===new Map(p.idMap.blocks).get("x")).payload.content[0].text,"original");});
test("cannot overwrite existing target or reuse committed plan",()=>{const {repo,options}=setup(),p=repo.control.prepareImport(options()),q=repo.control.prepareImport(options());repo.control.commitImport(p);err(()=>repo.control.commitImport(q),"CONFLICT");err(()=>repo.control.commitImport(p),"INVALID");err(()=>repo.control.prepareImport(options()),"CONFLICT");});
test("foreign or fabricated plan rejected",()=>{const a=setup(),b=setup(),p=a.repo.control.prepareImport(a.options());err(()=>b.repo.control.commitImport(p),"INVALID");err(()=>a.repo.control.commitImport({...p}),"INVALID");});
test("reject duplicate or old allocated IDs",()=>{const {options}=setup();err(()=>planWorkspaceImport(options({allocateId:()=>"a"})),"INVALID");err(()=>planWorkspaceImport(options({allocateId:()=>"same"})),"INVALID");});
test("broken internal page reference blocks import",()=>{const {options}=setup([block("broken","pageRef",{ref:{kind:"page",...scope,id:"missing"}})]);const p=planWorkspaceImport(options());assert.equal(p.report.ready,false);assert.equal(p.report.unresolvedPages[0].id,"missing");});
test("historical note revision requires explicit verified revision",()=>{const note={kind:"note",...scope,id:"n"},mapped={kind:"note",...targetScope,id:"n2"},s=setup([],{...citation,noteRef:note,noteRevision:4});const mappings=[{from,to},{from:note,to:mapped}],targetCatalog=[{ref:to,revisions:[]},{ref:mapped,revisions:[3]}];err(()=>planWorkspaceImport(s.options({mappings,targetCatalog})),"INVALID");targetCatalog[1].revisions=[4];assert.equal(planWorkspaceImport(s.options({mappings,targetCatalog})).report.ready,true);});
test("same source scope and unverified synthetic actor rejected",()=>{const {repo,options}=setup();err(()=>planWorkspaceImport(options({targetScope:scope})),"INVALID");err(()=>repo.control.prepareImport(options({actor:{uid:"A",emailVerified:false}})),"UNAUTHENTICATED");});
test("unknown future block prevents import without discarding export",()=>{const {options}=setup([{...block("future","futureType",{value:"preserve"}),typeVersion:2}]);err(()=>planWorkspaceImport(options()),"UNSUPPORTED");});

test("historical V2 is validated for isolated project archive only, not generic workspace import",()=>{
 const s=setup(),d=JSON.parse(s.options().text),b=d.confirmed.documents[0].blocks.find(b=>b.id==="q");
 const note={kind:"note",...scope,id:"n"},mapped={kind:"note",...targetScope,id:"n-copy"};
 b.typeVersion=2;b.payload={schemaVersion:1,kind:"notebookCitation",literal:"Cita QA",sourceRef:from,noteRef:note,sourceSnapshot:{workId:from.id,title:"QA"},consultedEdition:null,bibliography:null,locator:{kind:"page",value:"7"}};
 const options=s.options({text:JSON.stringify(d),mappings:[{from,to},{from:note,to:mapped}],targetCatalog:[{ref:to,revisions:[]}]});
 const checked=decodeWorkspaceBackup(options.text);
 assert.equal(checked.summary.restorable,false);assert.equal(checked.summary.archiveRestorable,true);
 err(()=>planWorkspaceImport(options),"UNSUPPORTED");
 const p=planArchivedWorkspaceImport(options);assert.equal(p.report.ready,true);assert.equal(p.report.unavailable[0].recordUnavailable,true);
 const copied=p.confirmed.documents.flatMap(d=>d.blocks).find(b=>b.typeVersion===2);
 assert.equal(copied.payload.sourceSnapshot.workId,to.id);assert.equal(copied.payload.literal,"Cita QA");
 b.typeVersion=3;const future=JSON.stringify(d);assert.equal(decodeWorkspaceBackup(future).summary.archiveRestorable,false);
 err(()=>planArchivedWorkspaceImport(s.options({text:future})),"UNSUPPORTED");
});
test("archive fixtures require an empty isolated repository at prepare and commit, restored pages read-only",()=>{
 const s=setup(),repo=createMemoryWorkspaceRepository({synthetic:true,roots:[]});
 err(()=>s.repo.control.prepareImport(s.options({archiveFixture:true})),"READ_ONLY");
 const p=repo.control.prepareImport(s.options({archiveFixture:true}));
 const other={scopeKind:"project",projectId:"other"};
 const q=repo.control.prepareImport(s.options({archiveFixture:true,targetScope:other,mappings:[{from,to:{...to,projectId:"other"}}],targetCatalog:[{ref:{...to,projectId:"other"},revisions:[]}]}));
 repo.control.commitImport(p);err(()=>repo.control.commitImport(q),"CONFLICT");
 const session=repo.connect(actor,targetScope);
 const b=session.readBackup().documents.flatMap(d=>d.blocks).find(b=>b.type==="paragraph");
 err(()=>session.saveBlock({operationId:"edit",blockId:b.id,expectedRevision:b.revision,payload:{content:[{text:"No modificar"}]}}),"READ_ONLY");
});
