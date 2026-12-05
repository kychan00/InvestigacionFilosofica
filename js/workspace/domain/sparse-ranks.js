// Pure rank allocator. Positive safe integers; order of equal ranks elsewhere
// remains rank + ID. Only the window containing the changed item is rewritten.
const MAX=BigInt(Number.MAX_SAFE_INTEGER),GAP=1024n;
const validRank=n=>Number.isSafeInteger(n)&&n>0;
export function allocateSparseRanks({order,targetId,previousRanks,maxWindow=16}){
  if(!Array.isArray(order)||new Set(order).size!==order.length||!(previousRanks instanceof Map)||!Number.isSafeInteger(maxWindow)||maxWindow<1||maxWindow>16)throw new TypeError("Orden inválido.");
  const index=order.indexOf(targetId);if(index<0)throw new TypeError("Elemento no disponible.");
  let prior=0;
  for(const id of order){if(id===targetId)continue;const rank=previousRanks.get(id);if(!validRank(rank)||rank<prior)throw new TypeError("Orden previo inválido.");prior=rank;}
  // Prefer the smallest window, then greater free space, then earlier position.
  for(let size=1;size<=Math.min(maxWindow,order.length);size++){
    let best=null;
    for(let start=Math.max(0,index-size+1);start<=Math.min(index,order.length-size);start++){
      const end=start+size;
      const low=start===0?0n:BigInt(previousRanks.get(order[start-1]));
      const high=end===order.length?MAX+1n:BigInt(previousRanks.get(order[end]));
      const room=high-low-1n;
      if(room<BigInt(size))continue;
      if(!best||room>best.room)best={start,end,low,high,room};
    }
    if(!best)continue;
    let step=(best.high-best.low)/BigInt(size+1);
    if(best.end===order.length&&step>GAP)step=GAP;
    const result=new Map();
    for(let i=0;i<size;i++){
      const id=order[best.start+i],rank=Number(best.low+BigInt(i+1)*step);
      if(!validRank(rank))throw new RangeError("Posición agotada.");
      if(previousRanks.get(id)!==rank)result.set(id,rank);
    }
    return result;
  }
  return null; // caller must reject atomically, never renumber entire page
}
