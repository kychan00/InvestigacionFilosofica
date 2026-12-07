// Browser QA read lifecycle; no persistence, network authority or auto-reopen.
export function createAuthorizedNotebookReadController({session,online=true,onState=()=>{},onDenied=()=>{}}){
 if(typeof session?.read!=="function"||typeof session?.disconnect!=="function")throw TypeError("Read session required");
 let generation=0,disposed=false,connected=online===true,state=connected?"idle":"offline";
 function publish(next){state=next;onState(next);}
 function disconnect(){
  if(disposed)return;
  connected=false;generation++;session.disconnect();publish("offline");
 }
 function reconnect(){
  if(disposed||connected)return;
  connected=true;generation++;publish("idle");
 }
 async function load(){
  if(disposed||!connected||session.ended||state==="reading"||state==="denied")return false;
  const ticket=++generation;publish("reading");
  try{
   await session.read();
   if(disposed||ticket!==generation||!connected||session.ended)return false;
   publish("ready");return true;
  }catch(error){
   if(!disposed&&ticket===generation&&connected&&!session.ended){
    if(["READ_ONLY","NOT_FOUND","CONFLICT"].includes(error?.code)){publish("denied");onDenied();}
    else publish(error?.code==="OFFLINE"?"unavailable":"failed");
   }
   return false;
  }
 }
 return Object.freeze({load,disconnect,reconnect,
  invalidate(){if(disposed)return;generation++;session.invalidate();publish(connected?"idle":"offline");},
  destroy(){disposed=true;generation++;},
  get state(){return state;},get online(){return connected;}});
}
