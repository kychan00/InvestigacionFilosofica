import test from "node:test";
import assert from "node:assert/strict";
import {createAuthorizedReadingViewSource} from "../js/workspace/application/authorized-reading-view-source.js";
import {filterReadingRows} from "../js/workspace/application/reading-filter.js";

function fixture(){
 const identity={synthetic:false,environment:"emulator",scope:{scopeKind:"project",projectId:"qa"}};
 const ref=id=>({kind:"workProject",scopeKind:"project",projectId:"qa",id});
 const state={role:null,status:null,currentPage:null,totalPages:null};
 const rows=[{ref:ref("a"),title:"Filosofía",status:"ready",record:{state},progress:{currentPage:null,totalPages:null,percent:null}},
  {ref:ref("b"),title:"Física",status:"unenrolled",record:null,progress:null},
  {ref:ref("c"),title:"Lógica",status:"incompatible",record:null,progress:null}];
 const projection={readingList:()=>rows,readingIssues:()=>[],readingBibliographyGet:ref=>({ref,title:"Ficha"}),readingBibliographyIssues:()=>[]};
 const session={identity,current:projection,ended:false};
 return {session,projection,ref};
}
test("authorized view preserves unknown tracking and does not expose a writer",()=>{
 const {session}=fixture(),source=createAuthorizedReadingViewSource(session),rows=source.plan.list();
 assert.equal(source.plan.update,undefined);assert.equal(source.plan.get,undefined);
 assert.deepEqual(rows.map(row=>[row.trackingStatus,row.state===null,row.progress===null,row.writable]),[["ready",false,false,false],["unenrolled",true,true,false],["incompatible",true,true,false]]);
 assert.equal(source.plan.identity.synthetic,false);
});
test("unknown tracking is distinct from explicitly unset filters",()=>{
 const {session}=fixture(),rows=createAuthorizedReadingViewSource(session).plan.list();
 assert.equal(filterReadingRows(rows).total,3);
 assert.equal(filterReadingRows(rows,{role:"unset"}).total,1);
 assert.equal(filterReadingRows(rows,{status:"unset"}).total,1);
 assert.equal(filterReadingRows(rows,{query:"logica"}).rows[0].ref.id,"c");
});
test("old view source fails closed after refresh or session termination",()=>{
 const {session,projection,ref}=fixture(),source=createAuthorizedReadingViewSource(session);
 assert.equal(source.bibliography.get(ref("a")).title,"Ficha");
 session.current={...projection};
 assert.throws(()=>source.plan.list(),{code:"SESSION_ENDED"});
 assert.throws(()=>source.bibliography.get(ref("a")),{code:"SESSION_ENDED"});
 session.current=projection;session.ended=true;
 assert.throws(()=>source.plan.issues(),{code:"SESSION_ENDED"});
});
test("synthetic or capability-less sessions cannot create an authorized view",()=>{
 const {session}=fixture();
 assert.throws(()=>createAuthorizedReadingViewSource({...session,identity:{...session.identity,synthetic:true}}),{code:"READ_ONLY"});
 assert.throws(()=>createAuthorizedReadingViewSource({...session,current:{}}),{code:"READ_ONLY"});
});
