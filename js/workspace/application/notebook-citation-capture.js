import {validatePayload} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
import {formatApa} from "../../research-citations-apa.js";
// Intermediate capture format, not a writable block or Firestore record.
// Preserve evidence, including the distinction between absent and empty.
const own=(v,k)=>Object.hasOwn(v,k);
const freeze=v=>{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v);}return v;};
const invalid=()=>fail("INVALID","Captura académica incompatible.");
export function readNotebookCitationCapture(value,scope){
 try{return validatePayload("citationRef",2,value,scope);}
 catch(error){if(error instanceof RangeError)fail("LIMIT","La captura supera 32 KiB; no se recortará la cita.");invalid();}
}
function preview(capture,sourceAvailable){
 const note={type:"quote",body:capture.literal,source:capture.sourceSnapshot,edition:capture.consultedEdition,bibliography:capture.bibliography,locator:{type:capture.locator.kind,value:capture.locator.value}};
 const apa=formatApa(note);
 const warnings=[...apa.warnings];
 if(!sourceAvailable)warnings.push("La lectura original ya no está disponible; se conserva su registro histórico.");
 if(!own(capture,"noteRevision"))warnings.push("La nota heredada no registra una revisión numérica.");
 if(!capture.consultedEdition||!Object.values(capture.consultedEdition).some(v=>v!==null&&v!==""))warnings.push("Edición consultada no especificada; no se presume la edición del registro.");
 // The existing formatter can propose a date from the catalog. Keep it
 // explicitly a preview, not proof of the actual consulted edition.
 return freeze({citation:apa.citation,text:apa.text,reference:apa.reference,citationReady:apa.citationReady,referenceReady:apa.referenceReady,warnings});
}
export function prepareNotebookCitation({projection,noteRef}){
 const identity=projection?.identity;
 if(identity?.synthetic!==true||identity.scope?.scopeKind!=="project"||typeof identity.uid!=="string")invalid();
 const evidence=projection.citationEvidence(noteRef);
 if(!evidence)fail("NOT_FOUND","No hay cita literal disponible en esta nota.");
 const scope=identity.scope;
 const capture=readNotebookCitationCapture({schemaVersion:1,kind:"notebookCitation",literal:evidence.literal,
  sourceRef:{kind:"workProject",...scope,id:evidence.source.workId},noteRef:evidence.noteRef,
  ...(evidence.noteRevision===null?{}:{noteRevision:evidence.noteRevision}),
  sourceSnapshot:evidence.source.metadata,consultedEdition:evidence.edition,bibliography:evidence.bibliography,
  locator:{kind:evidence.locator.type,value:evidence.locator.value}},scope);
 return freeze({identity:JSON.parse(JSON.stringify(identity)),capture,sourceAvailable:evidence.sourceAvailable,preview:preview(capture,evidence.sourceAvailable)});
}
// Re-read an independently refreshed projection before committing a user
// decision; changed literal, edition, bibliography, locator, availability,
// revision or owner requires another review. Nothing is persisted here.
export function confirmNotebookCitation({projection,review,confirmed}){
 if(confirmed!==true)fail("INVALID","Confirme explícitamente la captura.");
 if(!review||!equal(review.identity,projection?.identity))fail("CONFLICT","La cuenta o ámbito de la revisión cambió.");
 const current=prepareNotebookCitation({projection,noteRef:review.capture?.noteRef});
 if(!equal(review,current))fail("CONFLICT","La evidencia cambió. Revise nuevamente la cita.");
 return current.capture;
}

// Explicit local descriptor only. No insertion, CAS, Firestore write or
// automatic conversion of legacy v1 blocks is performed here.
export function confirmNotebookCitationBlock(options){
 const payload=confirmNotebookCitation(options);
 return freeze({type:"citationRef",typeVersion:2,payload});
}
