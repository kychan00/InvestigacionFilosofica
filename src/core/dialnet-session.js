// Session-scoped public record lookup; no localStorage, fetch, or private-note access.
import { buildDialnetIndex } from "./dialnet-index.js";
import { planDialnetRecovery } from "./dialnet-recovery.js?v=20261130-all-types-v1";
import { buildDialnetSearchUrl, isDialnetRecoveryArticle } from "./dialnet-search.js?v=20261130-all-types-v1";

export function createDialnetSession({manifest=null,maxEntries=64,clock=Date.now}={}){
  if(!Number.isSafeInteger(maxEntries)||maxEntries<1||maxEntries>256)throw new TypeError("Invalid cache limit");
  let index=null,reviews=[],enabled=false;
  // Only callers that load a reviewed first-party manifest may enable links.
  if(manifest?.enabled===true&&manifest?.rightsApproved===true){
    try{
      index=buildDialnetIndex(manifest.snapshot);
      reviews=JSON.parse(JSON.stringify(manifest.reviews||[]));
      enabled=Array.isArray(reviews)&&reviews.length<=10000;
    }catch{index=null;reviews=[];}
  }
  const cache=new Map();
  return Object.freeze({
    access(work){
      const searchUrl=buildDialnetSearchUrl(work);
      if(!searchUrl||!isDialnetRecoveryArticle(work)||!index||!enabled)return {searchUrl,recordUrl:null,status:searchUrl?"search-only":"unsupported"};
      // Public bibliographic projection only. Never cache arbitrary object fields.
      const w={id:work.id,type:work.type,title:work.title,doi:work.doi,year:work.year,journal:work.journal,venue:work.venue,
        authors:(Array.isArray(work.authors)?work.authors:[]).map(a=>typeof a==="string"?a:{name:a?.name}),
        titleVariants:(Array.isArray(work.titleVariants)?work.titleVariants:[]).map(v=>typeof v==="string"?v:{title:v?.title})};
      const key=JSON.stringify(w),now=clock();
      const old=cache.get(key);
      if(old&&now>=old.time&&now-old.time<60000){
        cache.delete(key);cache.set(key,old);
        // Never cache a reviewed link across a time-based policy boundary.
        if(!old.value.recordUrl)return {...old.value};
      }
      const p=planDialnetRecovery(w,{snapshot:index.lookup(w),reviews,allowReviewedLinks:true,now});
      const value={searchUrl:p.searchUrl,recordUrl:p.recordUrl,status:p.status};
      cache.delete(key);cache.set(key,{time:now,value});
      while(cache.size>maxEntries)cache.delete(cache.keys().next().value);
      return {...value};
    },
    clear(){cache.clear();},
    get size(){return cache.size;}
  });
}

// Intentionally disabled: no real authorized/reviewed manifest has been published.
// Do not replace this with arbitrary remote or user-supplied metadata.
export const publicDialnetSession=createDialnetSession();
