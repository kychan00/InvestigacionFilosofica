import assert from "node:assert/strict";
import {once} from "node:events";
import {createRequire} from "node:module";
import {readFile} from "node:fs/promises";
import path from "node:path";
import {initializeTestEnvironment} from "@firebase/rules-unit-testing";
import {doc,setDoc,Timestamp} from "firebase/firestore";
import {createTrustedEmulator} from "./workspace-trusted-emulator.mjs";
import {createRichLabServer} from "../workspace-editor-spike/lab-server.mjs";
const projectId="demo-workspace-persistent-browser",scope={scopeKind:"project",projectId:"p"},basePath=["users","alice","projects","p"],t=Timestamp.fromMillis(1000);
const engine=process.env.WORKSPACE_BROWSER??"chromium";
if(!["chromium","webkit"].includes(engine))throw Error("Unsupported engine");
const require=createRequire(path.resolve(process.env.WORKSPACE_PLAYWRIGHT_ROOT,"package.json"));
const rules=await readFile(new URL("./workspace-candidate.rules",import.meta.url),"utf8");
const env=await initializeTestEnvironment({projectId,firestore:{rules}});
const trusted=createTrustedEmulator(projectId),session=trusted.connect(scope,"verified-alice-fixture");
let server,browser,context;
try{
 await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,...basePath),{workspaceVersion:1,status:"active",treeRevision:1});
  await setDoc(doc(db,...basePath,"wsPages","a"),{schemaVersion:1,title:"P",parentPageId:null,rank:1024,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:t,updatedAt:t});
  await setDoc(doc(db,...basePath,"wsBlocks","x"),{schemaVersion:1,pageId:"a",rank:1024,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Texto inicial"}]},lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t});
 });
 server=await createRichLabServer({persistence:{emulatorOnly:true,readPage:session.readPage,saveBlock:session.saveBlock}});server.listen(0,"127.0.0.1");await once(server,"listening");
 const base="http://127.0.0.1:"+server.address().port;
 assert.equal((await fetch(base+"/api/page")).status,403);
 browser=await require("playwright")[engine].launch({headless:true});
 context=await browser.newContext({viewport:{width:390,height:844}});const page=await context.newPage(),errors=[],outbound=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}return route.continue();});
 await page.goto(base+"/persistent");const editor=page.locator(".if-ws-rich-document .tiptap");
 await editor.getByText("Texto inicial",{exact:true}).waitFor();await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" y reflexión");
 await page.getByRole("button",{name:"Guardar contenido",exact:true}).click();await page.getByText("Contenido guardado en el emulador.",{exact:true}).waitFor();
 assert.equal((await session.readPage("a")).blocks[0].payload.content.map(s=>s.text).join(""),"Texto inicial y reflexión");
 assert.equal((await session.readPage("a")).blocks[0].revision,2);
 await page.reload();await editor.getByText("Texto inicial y reflexión",{exact:true}).waitFor();
 const identity=await editor.elementHandle();
 for(const theme of ["default","territory","marginalia","observatory"])for(const width of [390,768,1440]){
  await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  assert.equal(await editor.evaluate((node,previous)=>node===previous,identity),true);
 }
 await session.saveBlock({operationId:"external",blockId:"x",expectedRevision:2,payload:{content:[{text:"Cambio externo"}]}});
 await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" borrador");
 await page.getByRole("button",{name:"Guardar contenido",exact:true}).click();
 await page.getByText("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.",{exact:true}).waitFor();
 assert.match(await page.getByLabel("Borrador para recuperar").inputValue(),/borrador/);
 assert.equal((await session.readPage("a")).blocks[0].payload.content[0].text,"Cambio externo");
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);console.log(JSON.stringify({engine,result:"pass",scenario:"Tiptap persistent content, reload, responsive continuity, conflict"}));
}finally{await context?.close();await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}session.close();await trusted.close();await env.cleanup();}
