import {repositoryFail as fail} from "./workspace-repository-contract.js";

// UI adapter only. A projection is never recast as a synthetic plan and
// no mutation capability is exposed. Every access rechecks the same lease.
export function createAuthorizedReadingViewSource(session){
 const identity=session?.identity;
 if(identity?.synthetic!==false||identity.environment!=="emulator"||identity.scope?.scopeKind!=="project")fail("READ_ONLY","Sesión autorizada de lecturas requerida.");
 const current=session.current;
 if(!current||["readingList","readingBibliographyGet","readingIssues","readingBibliographyIssues"].some(k=>typeof current[k]!=="function"))fail("READ_ONLY","Consulta de lecturas no disponible.");
 function guard(){
  if(session.ended||session.current!==current)fail("SESSION_ENDED","La consulta dejó de estar vigente.");
 }
 const plan=Object.freeze({identity,list(){
  guard();const rows=current.readingList().map(row=>Object.freeze({
   ref:row.ref,title:row.title,trackingStatus:row.status,projectStatus:row.projectStatus,
   state:row.record?.state??null,progress:row.progress,writable:false
  }));guard();return Object.freeze(rows);
 },issues(){guard();const issues=current.readingIssues();guard();return issues;}});
 const bibliography=Object.freeze({identity,get(ref){guard();const row=current.readingBibliographyGet(ref);guard();return row;},
  issues(){guard();const issues=current.readingBibliographyIssues();guard();return issues;}});
 return Object.freeze({plan,bibliography,guard});
}
