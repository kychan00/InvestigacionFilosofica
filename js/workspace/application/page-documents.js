import { createDocumentFromOutline } from "../domain/block-document.js";
import {createNativeEditorSession} from "./native-editor-session.js";
// One model per page per scope. Templates are applied only at first creation.
export function createPageDocuments({scope,allocateId}){
  const models=new Map();
  return Object.freeze({
    open(page){
      if(!page||page.status!=="active")throw new Error("Página no disponible.");
      if(!models.has(page.id))models.set(page.id,createDocumentFromOutline({pageId:page.id,scope,outline:page.outline??[],allocateId}));
      return models.get(page.id);
    },
    hasPending(ids){return ids.some(id=>models.has(id)&&createNativeEditorSession(models.get(id)).pending>0);},
    clear(){models.clear();}
  });
}
