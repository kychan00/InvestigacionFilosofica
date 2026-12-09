import {confirmNotebookCitationBlock} from "./notebook-citation-capture.js";
import {editList} from "../domain/rich-list-operations.js";
import {createRichProjection} from "./rich-editor-projection.js";
import {createNativeEditorSession} from "./native-editor-session.js";
const ordinary=new Set(["paragraph","heading","list","quoteText","todo","divider"]);
const copy=json=>JSON.parse(JSON.stringify(json));
// One controller per mounted page, local-only. No direct write from raw editor JSON.
export function createRichEditorController({model,allocateId,references,unifiedCatalog=null}){
  const session=createNativeEditorSession(model);
  let projection=createRichProjection(model),rejected=null,composition=null;
  function clean(){
    if(session.pending||rejected||composition)throw new Error("Resuelva el borrador o la composición antes de continuar.");
  }
  function refresh(){projection=createRichProjection(model);return copy(projection.json);}
  function prepare(json){
    if(session.pending||rejected)throw new Error("Hay un borrador pendiente.");
    return projection.read(json);
  }
  function commit(json){
    const proposals=prepare(json);
    const count=model.applyRichEdits({expectedStructureRevision:projection.structureRevision,proposals});
    refresh();return count;
  }
  function reject(json,error){if(!rejected)rejected={json:copy(json),message:String(error?.message??error)};}
  function accept(json){
    try{
      if(composition){prepare(json);composition.json=copy(json);return 0;}
      return commit(json);
    }catch(error){reject(json,error);throw error;}
  }
  function startComposition(){if(composition)return false;clean();composition={json:null};return true;}
  function finishComposition(finalJson){
    if(!composition)return 0;
    const candidate=finalJson??composition.json;composition=null;
    if(rejected)throw new Error("Composición rechazada; recupere el borrador antes de continuar.");
    if(!candidate)return 0;
    return accept(candidate);
  }
  function command(intent){
    clean();
    // Validate the original projection before explicit structural commands.
    projection.read(projection.json);
    const {kind,id,beforeId=null}=intent;
    const result=session.structural(()=>{
      switch(kind){
        case "insert":
          if(!ordinary.has(intent.type))throw new Error("Seleccione una referencia existente.");
          return model.insert({id:allocateId(),type:intent.type,beforeId});
        case "reference":{
          const entry=references?.select(intent.type,intent.key);
          if(!entry)throw new Error("Referencia no disponible.");
          return model.insert({id:allocateId(),type:entry.type,payload:entry.payload,beforeId});
        }
        case "unifiedReference":{
          if(unifiedCatalog?.pageId!==model.pageId||!model.acceptsLocalNotebookIdentity?.(unifiedCatalog?.identity))throw new Error("Catálogo local no autorizado.");
          const entry=unifiedCatalog.select(intent.key);
          if(!model.acceptsLocalNotebookIdentity(entry.identity)||entry.action!=="link"||!["pageRef","workRef","noteRef"].includes(entry.type))throw new Error("Seleccione un vínculo vivo; las citas requieren revisión.");
          return model.insert({id:allocateId(),type:entry.type,payload:entry.payload,beforeId});
        }
        case "notebookCitation":{
          if(typeof model.insertNotebookCitation!=="function")throw new Error("Capturas V2 solo disponibles en el prototipo local.");
          const descriptor=confirmNotebookCitationBlock({projection:intent.projection,review:intent.review,confirmed:intent.confirmed});
          return model.insertNotebookCitation({id:allocateId(),descriptor,identity:intent.projection.identity,beforeId});
        }
        case "convertSlash":
          if(!ordinary.has(intent.type))throw new Error("Tipo no disponible.");
          return model.convertSlash(id,intent.type);
        case "listEdit":{
          const b=model.get(id);if(b?.status!=="active"||b.type!=="list")throw new Error("Lista no disponible.");
          const {payload,selection}=editList(b.payload,intent,model.scope);
          model.update(id,payload);return {id,selection};
        }
        case "listKind":{
          const b=model.get(id);if(b?.status!=="active"||b.type!=="list")throw new Error("Lista no disponible.");
          return model.update(id,{...b.payload,kind:intent.value});
        }
        case "headingLevel":{
          const b=model.get(id);if(b?.status!=="active"||b.type!=="heading")throw new Error("Encabezado no disponible.");
          return model.update(id,{...b.payload,level:intent.value});
        }
        case "toggleTodo":{
          const b=model.get(id);if(b?.status!=="active"||b.type!=="todo")throw new Error("Tarea no disponible.");
          return model.update(id,{...b.payload,checked:!b.payload.checked});
        }
        case "split":return model.splitParagraph(id,allocateId(),intent.offset);
        case "join":return model.joinParagraphs(id,intent.followingId);
        case "move":return model.move(id,beforeId);
        case "duplicate":return model.duplicate(id,allocateId());
        case "archive":return model.trash(id);
        case "restore":return model.restore(id);
        case "undo":return session.undo();
        case "redo":return session.redo();
        default:throw new Error("Operación enriquecida no compatible.");
      }
    });
    return {result,json:refresh()};
  }
  return Object.freeze({
    json:()=>copy(projection.json),prepare,accept,reject,command,startComposition,finishComposition,
    get composing(){return !!composition;},get pending(){return !!rejected||!!session.pending;},
    get rejected(){return rejected?copy(rejected):null;},
    resyncCanonical(){clean();return refresh();},
    // Explicit discard only; UI must offer recovery/copy first.
    discardRejected(){if(composition)throw new Error("Composición activa.");rejected=null;return refresh();}
  });
}
