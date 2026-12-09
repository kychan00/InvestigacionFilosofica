// Explicit QA fixtures, never an arbitrary project path from a query or DOM.
export const NOTEBOOK_QA_PROJECTS=Object.freeze(["qa-project","qa-project-other"]);
export function notebookQaScope(projectId){
 if(!NOTEBOOK_QA_PROJECTS.includes(projectId))throw TypeError("Unknown QA project");
 return Object.freeze({scopeKind:"project",projectId});
}
export function otherNotebookQaScope(scope){
 if(scope?.scopeKind!=="project")throw TypeError("Invalid QA scope");
 const current=notebookQaScope(scope.projectId);
 return notebookQaScope(NOTEBOOK_QA_PROJECTS.find(id=>id!==current.projectId));
}
