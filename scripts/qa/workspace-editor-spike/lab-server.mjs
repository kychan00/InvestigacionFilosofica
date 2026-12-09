// Explicit manual invocation only; loopback with exact resource allowlist.
import {build} from "esbuild";
import {createServer} from "node:http";
import {randomBytes} from "node:crypto";
import {validateStructuralOperation} from "../../../js/workspace/application/structural-operation.js";
import {readFile} from "node:fs/promises";
import {fileURLToPath} from "node:url";
const here=new URL(".",import.meta.url),root=new URL("../../../",here);
export async function createRichLabServer({persistence=null,authorizedEmulator=false}={}){
if(persistence!==null&&(persistence.emulatorOnly!==true||typeof persistence.readPage!=="function"||typeof persistence.saveBlock!=="function"))throw Error("Emulator persistence required");
function localAddress(value){
 const m=/^(127\.0\.0\.1|localhost):(\d+)$/.exec(value||"");
 if(!m||+m[2]<1||+m[2]>65535)throw Error("Loopback emulator required");
 return "127.0.0.1:"+Number(m[2]);
}
if(typeof authorizedEmulator!=="boolean")throw Error("Explicit QA flag required");
const qa=authorizedEmulator?{project:"demo-workspace-validation",auth:localAddress(process.env.FIREBASE_AUTH_EMULATOR_HOST),firestore:localAddress(process.env.FIRESTORE_EMULATOR_HOST)}:null;
const capability=persistence?randomBytes(32).toString("hex"):null;
const buildEntry=entry=>build({absWorkingDir:fileURLToPath(here),entryPoints:[entry],bundle:true,format:"esm",platform:"browser",write:false});
const [bundle,shellBundle,persistentBundle,authorizedBundle,authorizedSdkBundle,readingBundle]=await Promise.all([buildEntry("lab-client.mjs"),buildEntry("shell-client.mjs"),persistence?buildEntry("persistent-client.mjs"):null,buildEntry("authorized-notebook-client.mjs"),qa?build({absWorkingDir:fileURLToPath(here),entryPoints:["authorized-notebook-sdk-client.mjs"],nodePaths:[fileURLToPath(new URL("../firebase-emulator/node_modules/",here))],bundle:true,format:"esm",platform:"browser",write:false}):null,buildEntry("reading-client.mjs")]);
const html='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Tiptap · laboratorio local</title><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/components.css"><link rel="stylesheet" href="/shell.css"><link rel="stylesheet" href="/editor.css"><link rel="stylesheet" href="/lab.css"></head><body><main id="spike" class="if-ui-root if-ws-shell" data-profile-shell="marginalia" data-theme="light"><h1>Laboratorio Tiptap</h1><label>Apariencia <select id="theme" aria-label="Apariencia"><option value="default">Predeterminado</option><option value="territory">Territorio</option><option value="marginalia" selected>Marginalia</option><option value="observatory">Observatorio</option></select></label> <label>Luminosidad <select id="light" aria-label="Luminosidad"><option value="light">Claro</option><option value="dark">Oscuro</option></select></label><p id="consult" role="status"></p></main><script type="module" src="/client.js"></script></body></html>';
const shellHtml='<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mesa Tiptap · laboratorio local</title><link rel="stylesheet" href="/tokens.css"><link rel="stylesheet" href="/components.css"><link rel="stylesheet" href="/surfaces.css"><link rel="stylesheet" href="/presentation.css"><link rel="stylesheet" href="/shell.css"><link rel="stylesheet" href="/editor.css"><link rel="stylesheet" href="/shell-lab.css"></head><body><div id="shell-mount"></div><script type="module" src="/shell-client.js"></script></body></html>';
const paths=new Map([["/research-notes.css",new URL("css/research-notes.css",root)],["/tokens.css",new URL("css/shared/tokens.css",root)],["/components.css",new URL("css/shared/components.css",root)],["/shell.css",new URL("css/workspace/shell.css",root)],["/editor.css",new URL("editor-ui.css",here)],["/surfaces.css",new URL("css/shared/surfaces.css",root)],["/presentation.css",new URL("css/shared/presentation.css",root)],["/shell-lab.css",new URL("../workspace-ui-lab/lab.css",here)]]);
const server=createServer(async(req,res)=>{
  res.setHeader("Cache-Control","no-store");res.setHeader("X-Content-Type-Options","nosniff");
  res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  const send=(code,type,body)=>{res.writeHead(code,{"Content-Type":type});res.end(body);};
  const origin="http://127.0.0.1:"+server.address()?.port;
  if(req.headers.host!=="127.0.0.1:"+server.address()?.port)return send(403,"text/plain","Local only");
  if(persistence&&req.url==="/persistent"&&req.method==="GET"){
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    return send(200,"text/html; charset=utf-8",html.replace('<title>Tiptap · laboratorio local</title>','<title>Persistencia · laboratorio local</title><meta name="workspace-capability" content="'+capability+'">').replace('src="/client.js"','src="/persistent-client.js"'));
  }
  if(persistence&&req.url==="/persistent-client.js"&&req.method==="GET")return send(200,"text/javascript; charset=utf-8",persistentBundle.outputFiles[0].contents);
  if(persistence&&["/api/page","/api/page/a","/api/page/b","/api/save","/api/structure"].includes(req.url)){
    if(req.headers["x-workspace-lab"]!==capability||(req.headers.origin&&req.headers.origin!==origin)||req.headers["sec-fetch-site"]==="cross-site")return send(403,"text/plain","Local capability required");
    try{
      let data;
      if(["/api/page","/api/page/a","/api/page/b"].includes(req.url)&&req.method==="GET")data=await persistence.readPage(req.url.endsWith("/b")?"b":"a");
      else if(["/api/save","/api/structure"].includes(req.url)&&req.method==="POST"&&req.headers["content-type"]==="application/json"){
        const chunks=[];let size=0;for await(const chunk of req){size+=chunk.length;if(size>65536)return send(413,"text/plain","Too large");chunks.push(chunk);}
        const op=JSON.parse(Buffer.concat(chunks).toString("utf8"));
        if(req.url==="/api/structure"){
          if(typeof persistence.mutateStructure!=="function"||!op||!["a","b"].includes(op.pageId))return send(400,"text/plain","Fixture page only");
          validateStructuralOperation(op);
          if(op.intent.newId&&!/^lab-[a-f0-9-]{36}$/.test(op.intent.newId))return send(400,"text/plain","Fixture block identity required");
          data=await persistence.mutateStructure(op);
        }else{
          if(!op||!(["x","y"].includes(op.blockId)||/^lab-[a-f0-9-]{36}$/.test(op.blockId)))return send(400,"text/plain","Fixture block only");
          const pages=await Promise.all(["a","b"].map(id=>persistence.readPage(id)));
          if(!pages.some(p=>p.writable&&p.blocks.some(b=>b.id===op.blockId)))return send(400,"text/plain","Fixture block only");
          data=await persistence.saveBlock(op);
        }
      }else return send(405,"text/plain","Method denied");
      return send(200,"application/json",JSON.stringify(data));
    }catch(e){const code=["CONFLICT","ACK_UNKNOWN","INVALID","READ_ONLY","NOT_FOUND","SESSION_ENDED","OFFLINE"].includes(e?.code)?e.code:"ACK_UNKNOWN";return send(409,"application/json",JSON.stringify({code}));}
  }
  if(req.method!=="GET")return send(403,"text/plain","Local only");
  if(req.url==="/")return send(200,"text/html; charset=utf-8",html);
  if(qa&&(req.url==="/notebook-authorized-sdk"||req.url==="/notebook-authorized-sdk?readings=1")){
    res.setHeader("Content-Security-Policy","default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src http://"+qa.auth+" http://"+qa.firestore+"; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
    return send(200,"text/html; charset=utf-8",html.replace('<html lang="es">','<html lang="es"'+(req.url.endsWith("?readings=1")?' data-notebook="true" data-readings="true" data-authorized-readings="true"':'')+' data-qa-project="'+qa.project+'" data-qa-auth="'+qa.auth+'" data-qa-firestore="'+qa.firestore+'">').replace('src="/client.js"','src="/authorized-notebook-sdk-client.js"').replace('<link rel="stylesheet" href="/shell.css">','<link rel="stylesheet" href="/surfaces.css"><link rel="stylesheet" href="/presentation.css"><link rel="stylesheet" href="/shell.css">'));
  }
  if(qa&&req.url==="/authorized-notebook-sdk-client.js")return send(200,"text/javascript; charset=utf-8",authorizedSdkBundle.outputFiles[0].contents);
  if(req.url==="/notebook-authorized"||req.url==="/notebook-authorized?reading-edit=1")return send(200,"text/html; charset=utf-8",html.replace('<html lang="es">',req.url.endsWith("?reading-edit=1")?'<html lang="es" data-notebook="true" data-readings="true" data-authorized-readings="true">':'<html lang="es">').replace('src="/client.js"','src="/authorized-notebook-client.js"').replace('<link rel="stylesheet" href="/shell.css">','<link rel="stylesheet" href="/surfaces.css"><link rel="stylesheet" href="/presentation.css"><link rel="stylesheet" href="/shell.css">'));
  if(req.url==="/authorized-notebook-client.js")return send(200,"text/javascript; charset=utf-8",authorizedBundle.outputFiles[0].contents);
  if(req.url==="/readings"||req.url==="/readings?protocol=1"||req.url==="/readings?concepts=1"||req.url==="/readings?arguments=1"||req.url==="/readings?atlas=1"||req.url==="/readings?writing=1"||req.url==="/readings?organization=1")return send(200,"text/html; charset=utf-8",html.replace('<html lang="es">',(req.url==="/readings?atlas=1"||req.url==="/readings?writing=1"||req.url==="/readings?organization=1")?'<html lang="es" data-readings="true" data-protocol="true" data-atlas="true">':req.url!=="/readings"?'<html lang="es" data-readings="true" data-protocol="true">':'<html lang="es" data-readings="true">').replace('<title>Tiptap · laboratorio local</title>','<title>Lecturas · laboratorio local</title>').replace('<h1>Laboratorio Tiptap</h1>','<h1>Mesa de trabajo · Lecturas</h1>').replace('src="/client.js"','src="/reading-client.js"').replace('<link rel="stylesheet" href="/shell.css">',((req.url==="/readings?atlas=1"||req.url==="/readings?writing=1"||req.url==="/readings?organization=1")?'<link rel="stylesheet" href="/research-notes.css">':'')+'<link rel="stylesheet" href="/surfaces.css"><link rel="stylesheet" href="/presentation.css"><link rel="stylesheet" href="/shell.css">'));
  if(req.url==="/reading-client.js")return send(200,"text/javascript; charset=utf-8",readingBundle.outputFiles[0].contents);
  if(req.url==="/notebook")return send(200,"text/html; charset=utf-8",html.replace('<html lang="es">','<html lang="es" data-notebook="true">').replace('<link rel="stylesheet" href="/shell.css">','<link rel="stylesheet" href="/surfaces.css"><link rel="stylesheet" href="/presentation.css"><link rel="stylesheet" href="/shell.css">'));
  if(req.url==="/performance")return send(200,"text/html; charset=utf-8",html.replace('<html lang="es">','<html lang="es" data-performance="true">'));
  if(req.url==="/shell")return send(200,"text/html; charset=utf-8",shellHtml);
  if(req.url==="/shell-client.js")return send(200,"text/javascript; charset=utf-8",shellBundle.outputFiles[0].contents);
  if(req.url==="/client.js")return send(200,"text/javascript; charset=utf-8",bundle.outputFiles[0].contents);
  if(req.url==="/lab.css")return send(200,"text/css; charset=utf-8","body{margin:0} #spike{max-width:960px;margin:auto;padding:1rem;box-sizing:border-box;background:var(--if-ui-surface);min-height:100vh} #spike>label{display:inline-flex;flex-wrap:wrap;margin:0 .5rem .75rem 0}");
  if(!paths.has(req.url))return send(404,"text/plain","Not in allowlist");
  try{return send(200,"text/css; charset=utf-8",await readFile(paths.get(req.url)));}catch{return send(404,"text/plain","Unavailable");}
});
return server;
}
if(process.argv[1]&&fileURLToPath(import.meta.url)===process.argv[1]){
  const port=Number(process.env.WORKSPACE_EDITOR_PORT??4181);
  if(!Number.isInteger(port)||port<1024||port>65535)throw new Error("Puerto inválido");
  const server=await createRichLabServer();
  server.listen(port,"127.0.0.1",()=>console.log("Tiptap lab: http://127.0.0.1:"+port+"/shell"));
}
