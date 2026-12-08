import {workspaceDocumentPath} from "./firestore-record-codec.js";
import {repositoryFail as fail} from "./workspace-repository-contract.js";

const deny=()=>fail("UNAUTHENTICATED","No se pudo verificar la sesión.");
const plain=v=>v!==null&&typeof v==="object"&&[Object.prototype,null].includes(Object.getPrototypeOf(v));
const seconds=v=>Number.isSafeInteger(v)&&v>=0;
// Candidate server-side identity contract. Inject ONLY the server's bound
// Firebase Admin verifier for the configured project in a future service.
// No browser-supplied UID, decoded JWT, SDK import or remote service here.
export function createTrustedRequestIdentity({projectId,verifyIdToken,now=Date.now}={}){
 if(typeof projectId!=="string"||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||typeof verifyIdToken!=="function"||typeof now!=="function")throw TypeError("Trusted verifier configuration required");
 const issuer="https://securetoken.google.com/"+projectId;
 return Object.freeze({
  async verify(authorization){
   if(typeof authorization!=="string"||authorization.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(authorization))deny();
   try{
    // checkRevoked=true also checks disabled users in Firebase Admin.
    const claims=await verifyIdToken(authorization.slice(7),true);
    const timestamp=now(),current=Math.floor(timestamp/1000);
    if(!plain(claims)||!Number.isSafeInteger(timestamp)||timestamp<0||
       claims.aud!==projectId||claims.iss!==issuer||claims.email_verified!==true||
       typeof claims.uid!=="string"||claims.uid!==claims.sub||
       !plain(claims.firebase)||claims.firebase.tenant!=null||
       !seconds(claims.auth_time)||!seconds(claims.iat)||!seconds(claims.exp)||
       claims.auth_time>claims.iat||claims.iat>current+30||claims.exp<=current||claims.exp<=claims.iat)deny();
    workspaceDocumentPath(claims.uid,{scopeKind:"personal"},"wsPages","identity");
    // No token, email, provider payload or arbitrary claim returned. Recent
    // authentication for destructive commands is checked separately.
    const authTime=claims.auth_time*1000,expiresAt=claims.exp*1000;
    if(!Number.isSafeInteger(authTime)||!Number.isSafeInteger(expiresAt))deny();
    return Object.freeze({uid:claims.uid,emailVerified:true,revocationChecked:true,authTime,expiresAt});
   }catch{deny();}
  }
 });
}
