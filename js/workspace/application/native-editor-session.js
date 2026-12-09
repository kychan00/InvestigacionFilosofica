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
  let view=null;
  model.localHistory.enable();
  const segments=value=>value?[{text:value}]:[];
  function writable(id){
    const b=model.get(id);
    if(model.readOnly||!b||b.status!=="active"||editableText(b)===null)throw new Error("Este bloque no admite edición de texto plano.");
    return b;
  }
  function stage(id,value,hint){
    const b=writable(id);if(typeof value!=="string")throw new TypeError("Texto inválido.");
    const previous=drafts.get(id);
    drafts.set(id,{value,hint:previous?previous.hint:hint?Object.freeze({...hint}):undefined,revision:previous?.revision??b.revision});
  }
  function commit(id){
    const b=writable(id);
    if(!drafts.has(id))return false;
    const {value,hint,revision}=drafts.get(id);
    if(b.revision!==revision)throw new Error("El bloque cambió desde el inicio del borrador; conserve una copia antes de resolverlo.");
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
  function rememberView(id,{start,end,direction="none",scrollTop=0}){
    const b=model.get(id),value=drafts.get(id)?.value??editableText(b);
    if(!b||b.status!=="active"||value===null||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>value.length)return false;
    view=Object.freeze({id,start,end,direction:["forward","backward","none"].includes(direction)?direction:"none",scrollTop:Number.isFinite(scrollTop)?Math.max(0,scrollTop):0,revision:b.revision});
    return true;
  }
  function restoreView(){
    if(!view)return null;
    const b=model.get(view.id),value=drafts.get(view.id)?.value??editableText(b);
    if(!b||b.status!=="active"||value===null||b.revision!==view.revision||view.end>value.length)return null;
    return view;
  }
  function paste(id,start,end,plain){
    const b=writable(id);
    if(drafts.has(id))throw new Error("Resuelva el borrador pendiente antes de pegar.");
    const old=editableText(b);
    if(typeof plain!=="string"||!Number.isSafeInteger(start)||!Number.isSafeInteger(end)||start<0||end<start||end>old.length)throw new Error("Selección de pegado inválida.");
    for(const i of [start,end])if(i>0&&i<old.length&&/[\uD800-\uDBFF]/.test(old[i-1])&&/[\uDC00-\uDFFF]/.test(old[i]))throw new Error("Selección Unicode inválida.");
    const text=plain.replace(/\r\n?/g,"\n");
    if(!text)return null;
    stage(id,old.slice(0,start)+text+old.slice(end),{old,start,end,inputType:"insertFromPaste"});
    commit(id);return start+text.length;
  }
  function requireClean(){if(drafts.size)throw new Error("Hay texto pendiente de aplicar; corríjalo antes de cambiar los bloques.");}
  function structural(fn){requireClean();return fn();}
  function history(direction){requireClean();return model.localHistory[direction]();}
  const session=Object.freeze({model,stage,commit,clearDraft,structural,format,paste,rememberView,restoreView,
    pendingIds:()=>Object.freeze([...drafts.keys()]),
    value:id=>drafts.has(id)?drafts.get(id).value:editableText(model.get(id)),
    hasDraft:id=>drafts.has(id),get pending(){return drafts.size;},
    get canUndo(){return !drafts.size&&model.localHistory.canUndo;},get canRedo(){return !drafts.size&&model.localHistory.canRedo;},
    undo:()=>history("undo"),redo:()=>history("redo")});
  sessions.set(model,session);return session;
}
