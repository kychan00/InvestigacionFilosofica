// Local semantic affinity and explicit relation contract. No external processing.
import {noteDocumentId} from "./research-notes-model.js";
export const RELATION_TYPES=Object.freeze({affinity:"Afinidad",contradiction:"Contradicción",foundation:"Fundamentación",influence:"Influencia",question:"Interrogación",comparison:"Comparación"});
export const MAX_LINKS_PER_NOTE=30;
export const ATLAS_NOTE_LIMIT=90;
export function relationId(from,to){
  noteDocumentId(from);noteDocumentId(to);
  if(from===to)throw new Error("same-note");
  return noteDocumentId([from,to].sort().map(encodeURIComponent).join("|"));
}
export function normalizeRelation(input){
  const fromId=noteDocumentId(input.fromId),toId=noteDocumentId(input.toId);
  const id=relationId(fromId,toId);
  if(!Object.hasOwn(RELATION_TYPES,input.type))throw new Error("invalid-relation-type");
  const description=String(input.description??"").trim();
  if(description.length>500)throw new Error("relation-too-long");
  return {id,fromId,toId,type:input.type,description};
}
const STOP=new Set("a al algo ante bajo con contra como cual cuando de del desde donde dos e el ella ellas ellos en entre era es esa ese eso esta este esto ha hacia hasta hay la las le les lo los mas me mi muy no nos o otra otro para pero por porque que quien se sin sobre son su sus tal te tiene todo tras tu un una uno unos y ya the of and to in is for on with by as are an".split(" "));
function tokens(n){
  const text=[n.title,n.body?.slice(0,16000),...(n.tags||[]),...(n.tags||[])].filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("es");
  const counts=new Map();
  for(const t of text.match(/[\p{L}\p{N}]{3,}/gu)||[]){
    if(STOP.has(t)||/^\d+$/.test(t))continue;
    counts.set(t,(counts.get(t)||0)+1);
  }
  return counts;
}
export function noteAffinities(notes,manual=[],{threshold=.22,topK=2}={}){
  const corpus=notes.filter(n=>n.includeInAtlas!==false).slice(0,ATLAS_NOTE_LIMIT);
  const counts=corpus.map(tokens),df=new Map();
  for(const c of counts)for(const t of c.keys())df.set(t,(df.get(t)||0)+1);
  const vectors=counts.map(c=>{
    const v=new Map([...c].map(([t,f])=>[t,(1+Math.log(f))*(1+Math.log((1+corpus.length)/(1+df.get(t))))]));
    const length=Math.hypot(...v.values());
    if(length)for(const [t,w] of v)v.set(t,w/length);
    return v;
  });
  const blocked=new Set(manual.map(l=>relationId(l.fromId,l.toId))),pairs=new Map();
  for(let i=0;i<corpus.length;i++){
    const candidates=[];
    for(let j=0;j<corpus.length;j++){
      if(i===j)continue;
      const id=relationId(corpus[i].id,corpus[j].id);
      if(blocked.has(id))continue;
      let score=0;const shared=[];
      for(const [t,w] of vectors[i])if(vectors[j].has(t)){const weight=w*vectors[j].get(t);score+=weight;shared.push([t,weight]);}
      if(score>=threshold&&shared.length>=2)candidates.push({id,fromId:corpus[i].id,toId:corpus[j].id,score:Math.min(1,score),terms:shared.sort((a,b)=>b[1]-a[1]).slice(0,4).map(a=>a[0]),kind:"suggested"});
    }
    candidates.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id)).slice(0,topK).forEach(l=>{if(!pairs.has(l.id))pairs.set(l.id,l);});
  }
  // Limit the degree of each node, not just each node's outgoing proposals.
  const degree=new Map(),result=[];
  for(const l of [...pairs.values()].sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id))){
    if((degree.get(l.fromId)||0)>=topK||(degree.get(l.toId)||0)>=topK)continue;
    result.push(l);degree.set(l.fromId,(degree.get(l.fromId)||0)+1);degree.set(l.toId,(degree.get(l.toId)||0)+1);
  }
  return result;
}
export function buildNoteAtlas(notes,links,{suggestions=true}={}){
  const eligible=notes.filter(n=>n.includeInAtlas!==false);
  const selected=eligible.slice(0,ATLAS_NOTE_LIMIT),ids=new Set(selected.map(n=>n.id));
  const manual=links.filter(l=>ids.has(l.fromId)&&ids.has(l.toId)&&Object.hasOwn(RELATION_TYPES,l.type));
  const groups=new Map();
  for(const n of selected){
    const key=n.source?.workId||"unknown";
    if(!groups.has(key))groups.set(key,{id:key,source:n.source,notes:[]});
    groups.get(key).notes.push(n);
  }
  return {notes:selected,groups:[...groups.values()],manual,suggested:suggestions?noteAffinities(selected,manual):[],total:eligible.length};
}
