// Local navigation metadata only. Scope remains in caller; no private URL or timestamp.
export function createPageRecents(limit=12){
  if(!Number.isInteger(limit)||limit<1||limit>100)throw new TypeError("Invalid recent limit");
  let ids=[];
  return Object.freeze({
    visit(id){if(typeof id!=="string"||!id)throw new TypeError("Page ID required");ids=[id,...ids.filter(x=>x!==id)].slice(0,limit);},
    list(model){return ids.filter(id=>model.visible(id)).map(id=>model.get(id));},
    clear(){ids=[];}
  });
}
