import {createNotesBoardView} from "./research-notes-board-view.js";
import {subscribeResearchBoard,saveResearchBoardPosition} from "./research-notes-store.js?v=20261128-notebook-v9-audit";
export function createNotesBoard({panel,onOpen}){
 return createNotesBoardView({panel,onOpen,subscribeBoard:subscribeResearchBoard,savePosition:saveResearchBoardPosition});
}
