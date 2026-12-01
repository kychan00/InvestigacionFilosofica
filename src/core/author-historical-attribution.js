// Scoped presentation policy; not a global authority merge or work ownership decision.
import {timelineHistoryAuthor} from "./author-timeline-history-identity.js?v=20261127-history-context-07ab-v1";
import {intellectualHistory,intellectualHistoryAuthorities} from "./author-intellectual-history.js?v=20261127-history-evidence-v1";
import {normalizedAuthorOrcid} from "./author-provenance.js";
import {workCollaboration} from "./author-collaborations.js?v=20261101-accurate-attribution-v1";
import {authorWorkDate} from "./author-timeline.js?v=20261128-history-temporal-07c-v1";
import {assessAuthorWorkDate} from "./author-temporal-review.js?v=20261128-history-temporal-07c-v1";

const norm=v=>String(v||"").normalize("NFD").replace(/\p{M}/gu,"").toLowerCase().replace(/[^\p{L}\p{N}]+/gu," ").trim();
const oa=v=>String(v||"").trim().match(/^(?:https?:\/\/(?:api\.)?openalex\.org\/(?:authors\/)?)?A?(\d+)$/i)?.[1]||null;
const qid=v=>String(v||"").trim().match(/^(?:https?:\/\/(?:www\.)?wikidata\.org\/(?:wiki|entity)\/)?(Q\d+)\/?$/)?.[1]||null;
// Exact titles from the production PDF review. These are review flags, NOT
// verified alternate author identities. Never expand by topic or substring.
const reviewTitles={
 Q8011:[
  "PENGARUH ATRIBUT PRODUK DAN GAYA HIDUP TERHADAP KEPUTUSAN PEMBELIAN SAMMRTPHONE REDMI DI ROYAL CELL BIMA",
  "Comparative Investigation on Tool Wear during End Milling of AISI H13 Steel with Different Tool Path Strategies"
 ],
 Q601364:[
  "Pre-trip Ratings and Social Networks User Behaviors for Recommendations in Touristic Web Portals",
  "Combining Users and Items Rankings for Group Decision Support",
  "Dominance Weighted Social Choice Functions for Group Recommendations"
 ],
 Q171195:["Khichdi Viplava Dekha Mamne","Kumbhipak","Nai Paudh","AKAAL AUR USKE BAAD - HINDI NAGARJUNA"]
};
const titleKeys=Object.fromEntries(Object.entries(reviewTitles).map(([id,rows])=>[id,new Set(rows.map(norm))]));
const editorialRoles=new Map([
 ["translator","Traducción"],["traductor","Traducción"],["traductora","Traducción"],["translation","Traducción"],
 ["editor","Edición"],["editora","Edición"],["edition","Edición"],["editing","Edición"],
 ["compiler","Compilación"],["compilador","Compilación"],["compiladora","Compilación"],
 ["commentator","Comentario"],["comentarista","Comentario"],["commentary","Comentario"],
 ["coordinator","Coordinación"],["coordinador","Coordinación"],["coordinadora","Coordinación"],["coordinacion","Coordinación"],
 ["illustrator","Ilustración"],["ilustrador","Ilustración"],["ilustradora","Ilustración"]
]);
const creatorRoles=new Set(["author","autor","autora","creator","creador","creadora","coauthor","coautor","coautora"]);
function roleOf(p){
 const roles=[p?.role,p?.contributorRole,p?.authorRole].map(norm).filter(Boolean);
 const editorial=roles.map(r=>editorialRoles.get(r)).filter(Boolean);
 if(editorial.length)return {kind:roles.some(r=>creatorRoles.has(r))?"ambiguous":"editorial",label:[...new Set(editorial)].join(" / ")};
 if(roles.length&&roles.every(r=>creatorRoles.has(r)))return {kind:"creator"};
 return {kind:"unknown"};
}
const personName=p=>norm(typeof p==="string"?p:p?.name||p?.displayName||p?.sourceDisplayName);
const peopleOf=w=>Array.isArray(w?.authors)?w.authors:[];
function historicalContext(author,works){
 const scoped=timelineHistoryAuthor(author,works);
 const history=intellectualHistory(scoped);
 if(!history)return null;
 const names=new Set([scoped.displayName,scoped.name,scoped.sourceDisplayName,...(intellectualHistoryAuthorities().find(a=>a.id===history.id)?.aliases||[])].map(norm).filter(Boolean));
 const ids=new Set([author?.openalexId,author?.sourceId,author?.id,...(Array.isArray(author?.linkedAuthorIds)?author.linkedAuthorIds:[])].map(oa).filter(Boolean));
 const orcid=normalizedAuthorOrcid(author?.orcid||author?.orcidId);
 return {history,names,ids,orcid};
}
function inspectPerson(p,ctx){
 const id=oa(p?.openalexId||p?.sourceId||p?.id), q=qid(p?.wikidataId), o=normalizedAuthorOrcid(p?.orcid||p?.orcidId||p?.id);
 const nameMatch=ctx.names.has(personName(p));
 const identifierMatch=Boolean((id&&ctx.ids.has(id))||q===ctx.history.id||(o&&ctx.orcid&&o===ctx.orcid));
 const conflict=Boolean((id&&ctx.ids.size&&!ctx.ids.has(id))||(q&&q!==ctx.history.id)||(o&&(!ctx.orcid||o!==ctx.orcid)));
 return {p,related:nameMatch||identifierMatch,conflict,role:roleOf(p),identifierMatch};
}
const decision=(status,reason,label,detail,extra={})=>({status,reason,label,detail,...extra});
function assess(work,ctx){
 if(!ctx)return null;
 const people=peopleOf(work).map(p=>inspectPerson(p,ctx));
 const related=people.filter(p=>p.related);
 const compatible=related.filter(p=>!p.conflict);
 const date=authorWorkDate(work);
 const dateAudit=assessAuthorWorkDate(work,date,ctx.history);
 if(related.some(p=>p.conflict)&&!compatible.length)return decision("review","identifier-conflict","Identidad por revisar","Los identificadores de la persona mencionada son incompatibles con la autoridad de esta ficha.");
 if(titleKeys[ctx.history.id]?.has(norm(work?.title)))return decision("review","production-title-flag","Atribución por revisar","Título señalado en la revisión de producción por posible homonimia. No se ha confirmado otra identidad ni eliminado el registro.");
 if(compatible.length&&compatible.every(p=>p.role.kind==="editorial"))return decision("editorial","explicit-editorial-role","Participación editorial",compatible.map(p=>p.role.label).join(" · ")+". El rol registrado no acredita autoría original.");
 if(related.some(p=>p.conflict)||compatible.some(p=>p.role.kind==="ambiguous"))return decision("review","mixed-evidence","Atribución por revisar","Hay identificadores o roles contradictorios en los metadatos de este registro.");
 // If the record is explicitly curated, preserve its metadata and distinguish
 // documented editorial roles rather than inferring them from a late year.
 const strong=compatible.some(p=>p.identifierMatch&&p.role.kind==="creator")||work?.attributionEvidence==="curated-historical-authority"&&compatible.some(p=>p.identifierMatch);
 const death=ctx.history.events.find(e=>e.type==="death");
 const historicalEdition=Boolean(death&&Number.isInteger(date.year)&&date.year>death.year);
 const undatedHistorical=ctx.history.events.some(e=>e.type==="floruit");
 const ambiguousCollaborators=people.filter(p=>!p.related).some(p=>p.role.kind!=="creator");
 const separateRoles=people.filter(p=>!p.related&&p.role.kind==="editorial");
 const suppressCollaboration=Boolean(separateRoles.length||((historicalEdition||undatedHistorical)&&(!strong||ambiguousCollaborators)));
 if(suppressCollaboration)return decision("context","edition-participants","Participantes de la edición","Los participantes pueden ser traductores, editores o comentaristas. Los metadatos no bastan para afirmar una coautoría original.",{dateAudit,suppressCollaboration:true});
 return dateAudit?.review?decision("context","temporal-review","Fecha por revisar",dateAudit.detail,{dateAudit}):null;
}
export function createHistoricalArchiveReview(author,works=[]){
 const ctx=historicalContext(author,works);
 const decisions=new Map();
 for(const work of works){
  const value=assess(work,ctx);
  if(value)decisions.set(work,value);
 }
 const byStatus=status=>[...decisions.values()].filter(d=>d.status===status).length;
 const analysisWorks=works.filter(w=>!["review","editorial"].includes(decisions.get(w)?.status));
 return {history:ctx?.history||null,decisions,analysisWorks,reviewCount:byStatus("review"),editorialCount:byStatus("editorial")};
}
export function historicalWorkCollaboration(work,author,decision){
 if(decision?.status==="review"||decision?.status==="editorial"||decision?.suppressCollaboration)return {kind:"unknown",count:0,coauthors:[]};
 return workCollaboration(work,author);
}
export function summarizeHistoricalCollaborations(author,works,review){
 const totals={individual:0,collaboration:0,unknown:0};
 const people=new Map();
 for(const work of works){
  const item=historicalWorkCollaboration(work,author,review.decisions.get(work));
  totals[item.kind]++;
  if(item.kind!=="collaboration")continue;
  for(const p of item.coauthors){
   const key=oa(p.id)||normalizedAuthorOrcid(p.orcid||p.id)||personName(p);
   if(!key)continue;
   const prev=people.get(key);
   people.set(key,{key,name:p.name,id:p.id||null,orcid:p.orcid||null,count:(prev?.count||0)+1});
  }
 }
 return {...totals,collaborators:[...people.values()].sort((a,b)=>b.count-a.count||a.name.localeCompare(b.name,"es"))};
}
