// Shared selection policy; no editor or DOM dependency.
export function richBlockContext(model,{anchorId=null,headId=null}={}){
  const blocks=model.active();
  const index=anchorId&&anchorId===headId?blocks.findIndex(b=>b.id===anchorId):-1;
  const block=blocks[index]??null,following=index>=0?blocks[index+1]??null:null;
  return Object.freeze({
    id:block?.id??null,type:block?.type??null,
    beforeId:following?.id??null,
    upBeforeId:index>0?blocks[index-1].id:null,
    downBeforeId:index>=0?blocks[index+2]?.id??null:null,
    canUp:index>0,canDown:index>=0&&index<blocks.length-1,
    canJoin:block?.type==="paragraph"&&following?.type==="paragraph"&&block.payload.semanticRole===following.payload.semanticRole,
    followingId:following?.id??null,
    canConvertSlash:block?.type==="paragraph"&&!block.payload.semanticRole&&!block.payload.content.some(s=>s.marks?.length)&&block.payload.content.map(s=>s.text).join("")==="/"
  });
}
