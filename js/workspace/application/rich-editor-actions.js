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
    joinOffset:block?.type==="paragraph"?block.payload.content.map(s=>s.text).join("").length:0,
    canConvertSlash:block?.type==="paragraph"&&!block.payload.semanticRole&&!block.payload.content.some(s=>s.marks?.length)&&block.payload.content.map(s=>s.text).join("")==="/"
  });
}

// Resolve the target from confirmed canonical records, never DOM order.
// The join boundary is derived from the original left paragraph.
export function structuralFocusTarget(before,activeAfter,intent){
  const id=intent.newId??intent.id;
  if(activeAfter.some(b=>b.id===id)){
    const previous=before.find(b=>b.id===id);
    const offset=intent.kind==="join"&&previous?.type==="paragraph"?previous.payload.content.map(s=>s.text).join("").length:0;
    return {id,offset};
  }
  if(intent.kind!=="archive"||!activeAfter.length)return null;
  const ordered=before.filter(b=>b.status==="active").sort((a,b)=>a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0));
  const index=ordered.findIndex(b=>b.id===id);
  if(index<0)return null;
  return {id:activeAfter[Math.min(index,activeAfter.length-1)].id,offset:0};
}
