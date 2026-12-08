import {createProfileResearchComposition} from "/js/workspace/application/profile-research-composition.js";
import {createProfileWorkspaceLifetime} from "/js/workspace/application/profile-workspace-lifetime.js";
const target=document.getElementById("shell-mount"),status=document.getElementById("profile-status");
const richFactory=location.pathname==="/profile-rich"?(await import("/vendor/workspace/editor-v1.js")).createTiptapEditorUI:null;
const alice={uid:"alice",emailVerified:true},bob={uid:"bob",emailVerified:true};
let user=alice,release=null;
const stores=new Map();
function fixtureSession(uid,scope){
 const key=JSON.stringify([uid,scope]);let s=stores.get(key);
 if(!s){s={treeRevision:1,pages:[],blocks:[],structureRevision:1};stores.set(key,s);}
 return {close(){},async readTree(){return {treeRevision:s.treeRevision,pages:structuredClone(s.pages),writable:true};},async readPage(id){return {page:structuredClone(s.pages.find(p=>p.id===id)),blocks:structuredClone(s.blocks.filter(b=>b.pageId===id)),structureRevision:s.structureRevision,visible:true,writable:true};},
 async mutateTree(op){const i=op.intent;s.pages.push({id:i.id,title:i.title,parentPageId:i.parentPageId,rank:s.pages.length*1024+1024,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[]});s.treeRevision++;return {status:"confirmed"};},
 async mutateStructure(op){const i=op.intent;if(i.kind!=="insert"||i.type!=="paragraph")throw Error("Unexpected fixture intent");s.blocks.push({schemaVersion:1,id:i.newId,pageId:op.pageId,rank:s.blocks.length*1024+1024,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[]},lastOperationId:op.operationId,updatedAt:Date.now()});s.structureRevision++;return {status:"confirmed"};},
 async saveBlock(op){const b=s.blocks.find(b=>b.id===op.blockId);if(b.revision!==op.expectedRevision)throw Object.assign(Error("Conflict"),{code:"CONFLICT"});Object.assign(b,{payload:structuredClone(op.payload),revision:b.revision+1,lastOperationId:op.operationId,updatedAt:Date.now()});return {status:"confirmed",block:structuredClone(b)};}};
}
const life=createProfileWorkspaceLifetime({enabled:true,getCurrentUser:()=>user,target,
 verify:async u=>({claims:{sub:u.uid,email_verified:true},expirationTime:new Date(Date.now()+600000).toISOString()}),
 createComposition:ctx=>createProfileResearchComposition({...ctx,isCurrent:()=>user?.uid===ctx.ownerUid&&!ctx.signal.aborted,
  richFactory,
  openPages:({scope})=>fixtureSession(ctx.ownerUid,scope),
  readDocument:async path=>({id:path.at(-1),status:"active"}),
  readCollection:async path=>{
   if(path[1]!==ctx.ownerUid)throw Error("Wrong account");
   const owner=ctx.ownerUid==="alice"?"Alfa":"Beta";
   switch(path.at(-1)){
    case "projects":return [{id:"p",title:"Proyecto "+owner},{id:"q",title:"Segundo "+owner}];
    case "library":return [{id:"w",title:"Biblioteca "+owner,authors:[{name:"Autor ficticio"}]}];
    case "works":return [{id:"w",title:"Obra "+owner+" "+path[3]}];
    case "notes":{
     const rows=[{id:"n",schemaVersion:1,type:"quote",title:"Cita "+owner,body:"Literal "+owner+" <b>texto</b>",source:{title:"Fuente "+owner},locator:{type:"page",value:"42"}}];
     if(ctx.ownerUid==="alice"){status.textContent="Consulta pendiente";return new Promise(resolve=>{release=()=>resolve(rows);});}
     return rows;
    }
    default:throw Error("Unexpected path");
   }
  }
 }),onChange:()=>{status.textContent=life.current?"Perfil listo":"Perfil retirado";}
});
document.getElementById("switch-owner").addEventListener("click",()=>{user=bob;void life.sync(user);});
document.getElementById("release-note").addEventListener("click",()=>{release?.();release=null;});
document.getElementById("retire-owner").addEventListener("click",()=>{user=null;life.retire();});
window.addEventListener("pagehide",()=>life.retire(),{once:true});
void life.sync(user);
