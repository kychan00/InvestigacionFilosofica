import {segmentText,replaceTextSegments,toggleTextMark} from "../domain/text-ranges.js";
// Local-only adapter. Canonical records remain owned by block-document.
const sessions=new WeakMap();
const text=segmentText;
const plain=content=>content.every(s=>!s.marks?.length&&!s.text.includes("\r"));
export function editableText(block){
  if(!block||block.typeVersion!==1)return null;
  const p=block.payload;
  if(["paragraph","heading","quoteText","todo"].includes(block.type)&&p.content.every(s=>!s.text.includes("\r")))return text(p.content);
  if(block.type==="list"&&p.items.every(i=>!i.children?.length&&plain(i.content)&&!text(i.content).includes("\n")))return p.items.map(i=>text(i.content)).join("\n");
  return null;
}
export function createNativeEditorSession(model){
  if(sessions.has(model))return sessions.get(model);
  const drafts=new Map();
  model.localHistory.enable();
  const segments=value=>value?[{text:value}]:[];
  function writable(id){
    const b=model.get(id);
    if(model.readOnly||!b||b.status!=="active"||editableText(b)===null)throw new Error("Este bloque no admite edición de texto plano.");
    return b;
  }
  function stage(id,value,hint){
    writable(id);if(typeof value!=="string")throw new TypeError("Texto inválido.");
    drafts.set(id,{value,hint});
  }
  function commit(id){
    const b=writable(id);
    if(!drafts.has(id))return false;
    const {value,hint}=drafts.get(id);
    if(value===editableText(b)){drafts.delete(id);return false;}
    const payload=b.type==="list"?{...b.payload,items:value.split("\n").map(line=>({content:segments(line)}))}:{...b.payload,content:replaceTextSegments(b.payload.content,value,hint)};
    model.update(id,payload); // on failure draft remains intact
    drafts.delete(id);return true;
  }
  function format(id,start,end,mark){
    requireClean();const b=writable(id);
    if(!Array.isArray(b.payload.content))throw new Error("Formato por selección no disponible en listas.");
    return model.update(id,{...b.payload,content:toggleTextMark(b.payload.content,start,end,mark)});
  }
  function clearDraft(id){drafts.delete(id);}
  function requireClean(){if(drafts.size)throw new Error("Hay texto pendiente de aplicar; corríjalo antes de cambiar los bloques.");}
  function structural(fn){requireClean();return fn();}
  function history(direction){requireClean();return model.localHistory[direction]();}
  const session=Object.freeze({model,stage,commit,clearDraft,structural,format,
    value:id=>drafts.has(id)?drafts.get(id).value:editableText(model.get(id)),
    hasDraft:id=>drafts.has(id),get pending(){return drafts.size;},
    get canUndo(){return !drafts.size&&model.localHistory.canUndo;},get canRedo(){return !drafts.size&&model.localHistory.canRedo;},
    undo:()=>history("undo"),redo:()=>history("redo")});
  sessions.set(model,session);return session;
}
