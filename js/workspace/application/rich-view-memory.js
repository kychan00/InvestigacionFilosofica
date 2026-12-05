// Ephemeral selection only, scoped by canonical model instance.
// Absolute engine positions are safe to restore only against the same revision vector.
const memory=new WeakMap();
const vector=model=>JSON.stringify([model.structureRevision,model.active().map(b=>[b.id,b.revision])]);
export function rememberRichView(model,selection){
  if(!selection||!["text","node","all"].includes(selection.type))return false;
  const fields=selection.type==="text"?["anchor","head"]:selection.type==="node"?["anchor"]:[];
  if(fields.some(k=>!Number.isSafeInteger(selection[k])||selection[k]<0))return false;
  memory.set(model,{version:vector(model),selection:Object.freeze({type:selection.type,...Object.fromEntries(fields.map(k=>[k,selection[k]]))})});
  return true;
}
export function restoreRichView(model){
  const saved=memory.get(model);
  return saved?.version===vector(model)?saved.selection:null;
}
