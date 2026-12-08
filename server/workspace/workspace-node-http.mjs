import {createServer} from "node:http";
import {Readable} from "node:stream";

export function createWorkspaceNodeServer(handler){
 if(typeof handler!=="function")throw TypeError("Handler required");
 return createServer({requestTimeout:30000,headersTimeout:15000,maxHeaderSize:16384},async(req,res)=>{
  const abort=new AbortController();
  res.once("close",()=>abort.abort());
  try{
   if(!req.url?.startsWith("/")||req.url.startsWith("//"))throw Error("Invalid route");
   const headers=new Headers();
   for(const [key,value] of Object.entries(req.headers)){
    if(Array.isArray(value))for(const item of value)headers.append(key,item);
    else if(value!==undefined)headers.append(key,value);
   }
   const body=["GET","HEAD","OPTIONS"].includes(req.method)?{}:{body:Readable.toWeb(req),duplex:"half"};
   const request=new Request("https://workspace.internal"+req.url,{method:req.method,headers,...body,signal:abort.signal});
   const response=await handler(request);
   if(res.destroyed)return;
   res.writeHead(response.status,Object.fromEntries(response.headers));
   res.end(Buffer.from(await response.arrayBuffer()));
  }catch{
   if(res.destroyed)return;
   if(res.headersSent){res.destroy();return;}
   res.writeHead(503,{"content-type":"application/json; charset=utf-8","cache-control":"no-store","x-content-type-options":"nosniff"});
   res.end('{"ok":false,"code":"ACK_UNKNOWN"}');
  }finally{if(!req.complete)req.resume();}
 });
}
