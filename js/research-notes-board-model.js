// World coordinates, independent of viewport, theme and filter state.
export const CARD_WIDTH=248, CARD_HEIGHT=198, BOARD_MAX=100000;
export const MIN_ZOOM=.35, MAX_ZOOM=2.5;
export function boardPosition(value){
  if(!value||typeof value.x!=="number"||typeof value.y!=="number"||!Number.isFinite(value.x)||!Number.isFinite(value.y))throw new Error("invalid-board-position");
  return {x:Math.round(Math.max(0,Math.min(BOARD_MAX,value.x))),y:Math.round(Math.max(0,Math.min(BOARD_MAX,value.y)))};
}
export function boardZoom(value){return Math.max(MIN_ZOOM,Math.min(MAX_ZOOM,Number.isFinite(value)?value:1));}
export function zoomAnchor(scroll,anchor,oldZoom,newZoom){
  return {left:Math.max(0,(scroll.left+anchor.x)*newZoom/oldZoom-anchor.x),top:Math.max(0,(scroll.top+anchor.y)*newZoom/oldZoom-anchor.y)};
}
export function layoutBoard(notes,saved=new Map()){
  const result=new Map(),occupied=[];
  const ordered=[...notes].sort((a,b)=>String(a.source?.workId||"").localeCompare(String(b.source?.workId||""))||String(a.id).localeCompare(String(b.id)));
  for(const n of ordered){
    if(!saved.has(n.id))continue;
    try{const p=boardPosition(saved.get(n.id));result.set(n.id,p);occupied.push(p);}catch{}
  }
  let slot=0;
  for(const n of ordered){
    if(result.has(n.id))continue;
    let p;
    do{
      p={x:24+(slot%5)*(CARD_WIDTH+24),y:24+Math.floor(slot/5)*(CARD_HEIGHT+24)};
      slot++;
      if(p.y>BOARD_MAX)throw new Error("board-capacity");
    }while(occupied.some(q=>Math.abs(q.x-p.x)<CARD_WIDTH+8&&Math.abs(q.y-p.y)<CARD_HEIGHT+8));
    result.set(n.id,p);occupied.push(p);
  }
  return result;
}
export function boardExtent(positions){
  let width=720,height=480;
  for(const p of positions.values()){width=Math.max(width,p.x+CARD_WIDTH+48);height=Math.max(height,p.y+CARD_HEIGHT+48);}
  return {width,height};
}
