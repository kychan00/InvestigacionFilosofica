// Private project archive: pure filtering, independent of DOM and storage.
const fold=value=>String(value??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es").trim();
export function selectProjectNotes(notes,works,{query="",type="all",collection="all",pinned=false,workId="all"}={}){
  const byId=new Map(works.map(w=>[w.id,w]));
  const terms=fold(query).split(/\s+/).filter(Boolean);
  return notes.filter(n=>{
    const work=byId.get(n.source?.workId);
    if(type!=="all"&&n.type!==type)return false;
    if(pinned&&!n.pinned)return false;
    if(workId!=="all"&&n.source?.workId!==workId)return false;
    if(collection==="detached"&&work)return false;
    if(collection==="unfiled"&&(!work||work.subprojectId))return false;
    if(!["all","detached","unfiled"].includes(collection)&&(!work||work.subprojectId!==collection))return false;
    const s=n.source||{},b=n.bibliography||{};
    const hay=fold([n.title,n.body,n.locator?.value,n.edition?.label,s.title,s.journal,s.year,
      ...(s.authors||[]).map(a=>a.name),b.title,b.authors,...(n.tags||[])].join(" "));
    return terms.every(t=>hay.includes(t));
  }).sort((a,b)=>Number(Boolean(b.pinned))-Number(Boolean(a.pinned)));
}
export function groupProjectNotes(notes,works,collections){
  const byId=new Map(works.map(w=>[w.id,w]));
  const byCollection=new Map(collections.map(c=>[c.id,c.title]));
  const groups=new Map();
  for(const n of notes){
    const id=n.source?.workId||"unknown";
    if(!groups.has(id)){
      const w=byId.get(id),s=n.source||{};
      groups.set(id,{id,work:w||null,title:s.title||w?.title||"Fuente sin título",authors:(s.authors||[]).map(a=>a.name).join("; "),year:s.year,collection:w?(byCollection.get(w.subprojectId)||"Sin colección"):"Lectura retirada",notes:[]});
    }
    groups.get(id).notes.push(n);
  }
  return [...groups.values()];
}
