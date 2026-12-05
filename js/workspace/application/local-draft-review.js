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
