// Presentation lifetime, not server authorization. The caller supplies the
// actual Firebase Auth user/token verifier and a trusted composition factory.
export function createProfileWorkspaceLifetime({enabled=false,getCurrentUser,verify,createComposition,target,onChange=()=>{},now=Date.now,schedule=setTimeout,cancel=clearTimeout}={}){
 const configured=enabled===true&&typeof getCurrentUser==="function"&&typeof verify==="function"&&typeof createComposition==="function"&&Boolean(target);
 let generation=null,composition=null,expiryTimer=null;
 function notify(){try{onChange();}catch{/* Presentation callbacks cannot retain a retired session. */}}
 function dispose(instance){try{instance?.destroy();}catch{/* No provider diagnostics or private payload. */}}
 function retire(){
  const old=generation,instance=composition;
  generation=null;composition=null;
  if(expiryTimer!==null){cancel(expiryTimer);expiryTimer=null;}
  if(old)old.controller.abort();
  dispose(instance);
  if(old||instance)notify();
 }
 function same(g){
  return generation===g&&!g.controller.signal.aborted&&getCurrentUser()===g.user&&g.user.emailVerified===true&&g.user.uid===g.uid;
 }
 function expiration(result,g){
  const expiry=Date.parse(result?.expirationTime);
  return result?.claims?.sub===g.uid&&result.claims.email_verified===true&&Number.isFinite(expiry)&&expiry>now()?expiry:null;
 }
 function arm(g){
  if(expiryTimer!==null){cancel(expiryTimer);expiryTimer=null;}
  function expire(){
   if(generation!==g)return;
   const remaining=g.expires-now();
   if(remaining<=0||!same(g)){retire();return;}
   expiryTimer=schedule(expire,Math.min(remaining,2147483647));
  }
  expire();
 }
 async function renew(g){
  const attempt=++g.refresh;
  try{
   const result=await verify(g.user);
   if(generation!==g||attempt!==g.refresh)return false;
   const expiry=expiration(result,g);
   if(!same(g)||expiry===null||g.expires<=now()){retire();return false;}
   g.expires=expiry;arm(g);return same(g)&&composition?.mounted===true;
  }catch{if(generation===g&&attempt===g.refresh)retire();return false;}
 }
 async function sync(user){
  if(!configured)return false;
  // Ignore a stale observer emission rather than retiring a newer account.
  if(getCurrentUser()!==user)return false;
  if(generation&&composition?.mounted===true&&same(generation)&&generation.expires>now())return renew(generation);
  retire();
  if(!user||user.emailVerified!==true||typeof user.uid!=="string"||!user.uid)return false;
  const g={user,uid:user.uid,controller:new AbortController(),expires:0,refresh:0};generation=g;
  let candidate=null;
  try{
   const result=await verify(user);
   if(!same(g)){if(generation===g)retire();return false;}
   const expiry=expiration(result,g);
   if(expiry===null){retire();return false;}
   g.expires=expiry;arm(g);
   if(!same(g))return false;
   candidate=await createComposition(Object.freeze({ownerUid:g.uid,signal:g.controller.signal}));
   if(!same(g)||g.expires<=now()){dispose(candidate);if(generation===g)retire();return false;}
   if(!candidate||candidate.ownerUid!==g.uid||typeof candidate.mount!=="function"||typeof candidate.destroy!=="function"){dispose(candidate);retire();return false;}
   if(candidate.mount(target)!==true||candidate.mounted!==true||!same(g)||g.expires<=now()){dispose(candidate);if(generation===g)retire();return false;}
   composition=candidate;candidate=null;
   notify();return composition!==null&&generation===g;
  }catch{dispose(candidate);if(generation===g)retire();return false;}
 }
 return Object.freeze({configured,sync,retire,get current(){
  return generation&&composition&&same(generation)&&generation.expires>now()&&composition.mounted===true?composition:null;
 }});
}
