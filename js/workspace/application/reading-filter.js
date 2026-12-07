import {READING_ROLES,READING_STATUSES} from "./reading-plan.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";
const normalized=value=>value.normalize("NFD").replace(/\p{M}/gu,"").toLocaleLowerCase("es").trim();
export function filterReadingRows(rows,{query="",role="all",status="all",offset=0,limit=20}={}){
 if(!Array.isArray(rows)||typeof query!=="string"||query.length>240||
  !["all","unset",...READING_ROLES].includes(role)||!["all","unset",...READING_STATUSES].includes(status)||
  !Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>50)fail("INVALID","Filtro de lecturas incompatible.");
 const tokens=normalized(query).split(/\s+/u).filter(Boolean);
 const match=(filter,value)=>filter==="all"||filter==="unset"&&value===null||filter===value;
 // Unavailable tracking is not an explicitly unset classification or status.
 const filtered=rows.filter(row=>(row.state===null?role==="all"&&status==="all":match(role,row.state.role)&&match(status,row.state.status))&&tokens.every(token=>normalized(row.title).includes(token)));
 const total=filtered.length,start=total===0?0:Math.min(Math.floor(offset/limit)*limit,Math.floor((total-1)/limit)*limit);
 return Object.freeze({rows:Object.freeze(filtered.slice(start,start+limit)),total,offset:start,previousOffset:start>0?Math.max(0,start-limit):null,nextOffset:start+limit<total?start+limit:null});
}
