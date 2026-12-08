import {WorkspaceRepositoryError} from "../../js/workspace/application/workspace-repository-contract.js";

const status=Object.freeze({INVALID:400,UNAUTHENTICATED:401,NOT_FOUND:404,NOT_ACTIVATED:409,READ_ONLY:403,CONFLICT:409,LIMIT:413,OFFLINE:503,ACK_UNKNOWN:503,SESSION_ENDED:401});
export function createWorkspaceHttpHandler({service,origin,path="/workspace"}={}){
 if(typeof service?.dispatch!=="function"||typeof origin!=="string"||new URL(origin).origin!==origin||!/^https:\/\//.test(origin)||typeof path!=="string"||!path.startsWith("/"))throw TypeError("Explicit service origin required");
 return async request=>{
  const incoming=new URL(request.url),allowed=request.headers.get("origin")===origin;
  const headers={"cache-control":"no-store","content-type":"application/json; charset=utf-8","x-content-type-options":"nosniff","vary":"Origin"};
  if(allowed)headers["access-control-allow-origin"]=origin;
  const json=(code,data)=>new Response(JSON.stringify(data),{status:code,headers});
  if(!allowed||incoming.pathname!==path||incoming.search)return json(403,{ok:false,code:"READ_ONLY"});
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers:{...headers,"access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"Authorization, Content-Type"}});
  if(request.method!=="POST"||request.headers.get("content-type")?.split(";")[0].trim()!=="application/json")return json(400,{ok:false,code:"INVALID"});
  try{
   const stream=request.body?.getReader();if(!stream)return json(400,{ok:false,code:"INVALID"});
   const chunks=[];let bytes=0;
   try{
    while(true){const {value,done}=await stream.read();if(done)break;bytes+=value.byteLength;if(bytes>256*1024){await stream.cancel();return json(413,{ok:false,code:"LIMIT"});}chunks.push(value);}
   }finally{stream.releaseLock();}
   const text=new TextDecoder("utf-8",{fatal:true}).decode(Buffer.concat(chunks));
   const result=await service.dispatch(request.headers.get("authorization"),text);
   return json(200,{ok:true,result});
  }catch(error){const code=error instanceof WorkspaceRepositoryError&&Object.hasOwn(status,error.code)?error.code:"ACK_UNKNOWN";return json(status[code],{ok:false,code});}
 };
}
