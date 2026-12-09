import {createNotebookProjection} from "./notebook-projection.js";
import {validateScope} from "../domain/block-schema.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
import {buildReadingBibliography} from "./reading-bibliography-core.js";

export function createSyntheticReadingBibliography({uid,scope,snapshot}){
 const owner=Object.freeze({...validateScope(scope)});
 if(owner.scopeKind!=="project"||snapshot?.synthetic!==true||snapshot.uid!==uid||snapshot.projectId!==owner.projectId)
  fail("READ_ONLY","Se requiere un snapshot bibliográfico sintético del proyecto.");
 const projection=createNotebookProjection({uid,scope:owner,snapshot});
 return buildReadingBibliography({projection,works:snapshot.works,bibliographies:snapshot.bibliographies});
}
