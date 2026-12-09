// QA cleanup: no step can prevent later independent cleanup. Do not expose raw
// exceptions (which may contain private document content) across the boundary.
export function runNotebookCleanup(steps){
 let failed=false;
 for(const step of steps){try{step();}catch{failed=true;}}
 if(failed)throw Error("Notebook cleanup incomplete");
}
