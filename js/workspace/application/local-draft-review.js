import {readRecoveryDraft,compareRecoveryDraft} from "./draft-recovery.js";
import {validBlockId} from "../domain/block-schema.js";
import {equalRepositoryPayload as equal,repositoryFail as fail} from "./workspace-repository-contract.js";
// Evidence comes from the authorized local journal; a fresh repository read
// is required by the caller. No mutation or replay here.
export function previewJournalRecovery({entry,blockId,page,scope}){
 if(!entry||!validBlockId(entry.sessionId)||!validBlockId(entry.versionId)||!Number.isSafeInteger(entry.revision)||entry.revision<1||entry.pageId!==page?.page?.id||!Array.isArray(page.blocks)||new Set(page.blocks.map(b=>b.id)).size!==page.blocks.length)fail("INVALID","Lectura de recuperación inválida.");
 const source=readRecoveryDraft(entry.evidence,blockId,scope);
 if(source.pageId!==entry.pageId||source.sourcePageId!==entry.pageId||source.sourceBlockId!==blockId)fail("INVALID","Identidad de recuperación distinta.");
 const comparison=compareRecoveryDraft(source,{...page,visible:page.visible===true&&page.writable===true},scope);
 return Object.freeze({pageId:entry.pageId,sessionId:entry.sessionId,versionId:entry.versionId,revision:entry.revision,blockId,structureRevision:page.structureRevision,comparison});
}
export function sameJournalRecovery(a,b){
 return !!a&&!!b&&equal(a,b);
}

// Review the ENTIRE historical session entry, not just the selected block.
// "alreadyPresent" is content equality at this read, not an original receipt.
export function previewJournalDiscard({entry,page,scope,currentSessionId}){
 if(!validBlockId(currentSessionId)||entry?.sessionId===currentSessionId||!Array.isArray(entry?.evidence?.drafts)||!entry.evidence.drafts.length||entry.evidence.drafts.length>500||!equal(entry.evidence.sourceScope,scope)||!equal(entry.evidence.targetScope,scope)||entry.evidence.uncertain!==null||page?.writable!==true||page?.visible!==true)fail("INVALID","Copia histórica no disponible para descarte.");
 const comparisons=Object.freeze(entry.evidence.drafts.map(d=>previewJournalRecovery({entry,blockId:d.blockId,page,scope}).comparison));
 const remaining=comparisons.filter(c=>c.state!=="alreadyPresent").length;
 return Object.freeze({pageId:entry.pageId,sessionId:entry.sessionId,versionId:entry.versionId,revision:entry.revision,structureRevision:page.structureRevision,comparisons,remaining});
}
// Return a narrowly scoped local deletion command only after identical fresh
// review and an explicit decision to discard every block in this entry.
export function reviewedJournalDiscard(previous,current,{confirmed=false}={}){
 if(confirmed!==true)fail("INVALID","Confirme el descarte de toda la copia.");
 if(!sameJournalRecovery(previous,current))fail("CONFLICT","La copia o la versión guardada cambió; revise de nuevo.");
 return Object.freeze({pageId:current.pageId,sourceSessionId:current.sessionId,expectedRevision:current.revision,expectedVersionId:current.versionId,reason:"discardReviewed"});
}
