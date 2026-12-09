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
// Match a live region's own text, not a descendant locator, and wait
// for the asynchronous controller/IndexedDB update.
async function statusText(page,label,value){
 try{await page.waitForFunction(({label,value})=>Array.from(document.querySelectorAll("[aria-label]")).some(el=>el.getAttribute("aria-label")===label&&el.textContent===value),{label,value});}
 catch(error){const actual=await page.getByLabel(label,{exact:true}).textContent().catch(()=>"<unavailable>");throw new Error("Expected "+label+": "+value+"; actual: "+actual,{cause:error});}
}
// Playwright 1.56.1 dispatchEvent uses a generic Event for composition
// types. EventInit.data is ignored, so explicitly construct the real
// browser event and verify the payload before testing the editor.
async function composition(editor,type,data){
 const received=await editor.evaluate((node,{type,data})=>{
  const event=new CompositionEvent(type,{data,bubbles:true,cancelable:true,composed:true});
  if(event.data!==data)throw Error("CompositionEvent lost data");
  let observed=null;
  node.addEventListener(type,e=>{observed={type:e.type,data:e.data,isComposition:e instanceof CompositionEvent};},{capture:true,once:true});
  node.dispatchEvent(event);return observed;
 },{type,data});
 assert.deepEqual(received,{type,data,isComposition:true});
}
try{
 await env.clearFirestore();await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,...basePath),{workspaceVersion:1,status:"active",treeRevision:1});
  await setDoc(doc(db,...basePath,"wsPages","a"),{schemaVersion:1,title:"P",parentPageId:null,rank:1024,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:t,updatedAt:t});
  await setDoc(doc(db,...basePath,"wsPages","b"),{schemaVersion:1,title:"Hipótesis",parentPageId:"a",rank:1024,status:"active",revision:1,templateId:"free",kind:"free",icon:"page",favorite:false,outline:[],structureRevision:1,createdAt:t,updatedAt:t});
  await setDoc(doc(db,...basePath,"wsBlocks","y"),{schemaVersion:1,pageId:"b",rank:1024,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Hipótesis inicial"}]},lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t});
  await setDoc(doc(db,...basePath,"wsBlocks","x"),{schemaVersion:1,pageId:"a",rank:1024,status:"active",revision:1,type:"paragraph",typeVersion:1,payload:{content:[{text:"Texto inicial"}]},lastOperationId:null,lastOperationKind:null,createdAt:t,updatedAt:t});
 });
 server=await createRichLabServer({persistence:{emulatorOnly:true,readPage:session.readPage,saveBlock:session.saveBlock,mutateStructure:session.mutateStructure}});server.listen(0,"127.0.0.1");await once(server,"listening");
 const base="http://127.0.0.1:"+server.address().port;
 assert.equal((await fetch(base+"/api/page")).status,403);
 browser=await require("playwright")[engine].launch({headless:true});
 context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:"block"});const page=await context.newPage(),errors=[],outbound=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}return route.continue();});
 await page.goto(base+"/persistent");const editor=page.locator(".if-ws-rich-document .tiptap");
 await editor.getByText("Texto inicial",{exact:true}).waitFor();const auto=page.getByLabel("Guardado automático",{exact:true});await auto.uncheck();await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" y reflexión");
 const nav=page.getByLabel("Página de investigación",{exact:true});
 const draftIdentity=await editor.elementHandle();
 await nav.selectOption("b");await page.getByText("Guarde o recupere el borrador antes de cambiar de página.",{exact:true}).waitFor();
 assert.equal(await nav.inputValue(),"a");assert.equal(await editor.evaluate((node,previous)=>node===previous,draftIdentity),true);
 await page.getByRole("button",{name:"Guardar contenido",exact:true}).click();await page.getByText("Contenido guardado en el emulador.",{exact:true}).waitFor();
 await nav.selectOption("b");await editor.getByText("Hipótesis inicial",{exact:true}).waitFor();assert.equal(await editor.count(),1);
 await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" revisada");
 await page.getByRole("button",{name:"Guardar contenido",exact:true}).click();await page.getByText("Contenido guardado en el emulador.",{exact:true}).waitFor();
 assert.equal((await session.readPage("b")).blocks[0].payload.content.map(s=>s.text).join(""),"Hipótesis inicial revisada");
 await nav.selectOption("a");await editor.getByText("Texto inicial y reflexión",{exact:true}).waitFor();assert.equal(await editor.count(),1);
 assert.equal((await session.readPage("a")).blocks[0].payload.content.map(s=>s.text).join(""),"Texto inicial y reflexión");
 assert.equal((await session.readPage("a")).blocks[0].revision,2);
 await page.reload();await editor.getByText("Texto inicial y reflexión",{exact:true}).waitFor();await auto.uncheck();
 const identity=await editor.elementHandle();
 for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"])for(const width of [390,768,1440]){
  await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  assert.equal(await editor.evaluate((node,previous)=>node===previous,identity),true);
 }
 await session.saveBlock({operationId:"external",blockId:"x",expectedRevision:2,payload:{content:[{text:"Cambio externo"}]}});
 await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" borrador");
 await page.getByRole("button",{name:"Guardar contenido",exact:true}).click();
 await page.getByText("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.",{exact:true}).waitFor();
 assert.match(await page.getByLabel("Borrador para recuperar").inputValue(),/borrador/);
 assert.equal((await session.readPage("a")).blocks[0].payload.content[0].text,"Cambio externo");
 await nav.selectOption("b");await page.getByText("Guarde o recupere el borrador antes de cambiar de página.",{exact:true}).waitFor();assert.equal(await nav.inputValue(),"a");assert.match(await page.getByLabel("Borrador para recuperar").inputValue(),/borrador/);
 const btn=name=>page.getByRole("button",{name,exact:true});
 await btn("Comparar versiones").click();
 const panel=page.getByRole("region",{name:"Comparación de conflicto"});
 await panel.waitFor();
 assert.match(await panel.getByLabel("Mi borrador",{exact:true}).textContent(),/borrador/);
 assert.equal(await panel.getByLabel("Versión guardada",{exact:true}).textContent(),"Cambio externo");
 // Stale comparison cannot authorize a new write.
 await session.saveBlock({operationId:"external2",blockId:"x",expectedRevision:3,payload:{content:[{text:"Otro cambio externo"}]}});
 await btn("Guardar mi borrador").click();await panel.getByText(/Las versiones cambiaron/).waitFor();
 assert.equal((await session.readPage("a")).blocks[0].revision,4);
 assert.equal(await panel.getByLabel("Versión guardada",{exact:true}).textContent(),"Otro cambio externo");
 await btn("Guardar mi borrador").click();await page.getByText("Borrador guardado tras revisión.",{exact:true}).waitFor();
 assert.equal((await session.readPage("a")).blocks[0].revision,5);
 assert.equal((await session.readPage("a")).blocks[0].payload.content.map(s=>s.text).join(""),"Texto inicial y reflexión borrador");
 // A second conflict: choose server version without a write or remount.
 await session.saveBlock({operationId:"external3",blockId:"x",expectedRevision:5,payload:{content:[{text:"Versión definitiva"}]}});
 await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" descartar");
 await btn("Guardar contenido").click();await page.getByText("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.",{exact:true}).waitFor();
 await btn("Comparar versiones").click();await panel.waitFor();
 await page.setViewportSize({width:390,height:844});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
 await btn("Usar versión guardada").click();await page.getByText("Versión guardada recuperada.",{exact:true}).waitFor();
 await editor.getByText("Versión definitiva",{exact:true}).waitFor();
 assert.equal(await editor.evaluate((node,previous)=>node===previous,identity),true);
 assert.equal((await session.readPage("a")).blocks[0].revision,6);
 await nav.selectOption("b");await editor.getByText("Hipótesis inicial revisada",{exact:true}).waitFor();
 // Autosave keeps the same editor while a write is pending. Hold the
 // request at the browser boundary and type again before releasing it.
 const automaticIdentity=await editor.elementHandle(),status=page.getByLabel("Estado de guardado",{exact:true});
 let release,arrivedResolve;const arrived=new Promise(r=>arrivedResolve=r),gate=new Promise(r=>release=r),ops=[];
 await page.route(base+"/api/save",async route=>{
  const op=route.request().postDataJSON();ops.push(op);
  if(ops.length===1){arrivedResolve();await gate;}
  await route.continue();
 });
 await auto.check();
 await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" A");
 let requestTimer;
  try{
   await Promise.race([arrived,new Promise((_,reject)=>{requestTimer=setTimeout(()=>reject(Error("Autosave request missing")),15000);})]);
  assert.equal(await status.textContent(),"Guardando…");
  await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" B");
  assert.equal(await editor.evaluate((node,previous)=>node===previous,automaticIdentity),true);
 }finally{clearTimeout(requestTimer);release();}
 await statusText(page,"Estado de guardado","Todos los cambios guardados.");
 assert.equal(ops.length,2);assert.equal(ops[1].expectedRevision,ops[0].expectedRevision+1);assert.notEqual(ops[0].operationId,ops[1].operationId);
 assert.equal((await session.readPage("b")).blocks[0].payload.content.map(s=>s.text).join(""),"Hipótesis inicial revisada A B");
 await page.unroute(base+"/api/save");
 // A conflict detected by autosave must not retry or overwrite.
 let conflictAttempts=0;
  await page.route(base+"/api/save",async route=>{conflictAttempts++;await route.continue();});
  await session.saveBlock({operationId:"external-auto",blockId:"y",expectedRevision:4,payload:{content:[{text:"Cambio de otra sesión"}]}});
 await editor.click();await page.keyboard.press("ControlOrMeta+End");await page.keyboard.insertText(" pendiente");
 await page.getByText("Guardado no confirmado. Borrador conservado; copie y compare antes de recargar.",{exact:true}).waitFor();
 // Observe a full debounce window, including rejected retry attempts.
  await page.waitForTimeout(1500);
  assert.equal(conflictAttempts,1,"Autosave conflict must not retry");await page.unroute(base+"/api/save");
 assert.equal((await session.readPage("b")).blocks[0].revision,5);
 assert.match(await page.getByLabel("Borrador para recuperar").inputValue(),/pendiente/);
 await btn("Comparar versiones").click();await panel.waitFor();await btn("Usar versión guardada").click();
 await editor.getByText("Cambio de otra sesión",{exact:true}).waitFor();
 // Structural editing uses only confirmed snapshots; no optimistic
 // structure or local undo of a committed remote operation.
 await auto.uncheck();assert.equal(await auto.isChecked(),false);
 // Set an actual DOM caret, not platform-specific document-end/arrow
 // shortcuts. Let ProseMirror observe the selection before key input.
 async function caret(text,offset){
  const p=editor.locator("p").filter({hasText:text});
  assert.equal(await p.count(),1,"Expected unique paragraph for caret");
  await p.evaluate(async(node,{text,offset})=>{
   if(node.textContent!==text)throw Error("Unexpected paragraph: "+node.textContent);
   node.closest("[contenteditable=true]").focus();
   const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
   let part,left=offset,placed=false;
   while((part=walker.nextNode())){
    if(left<=part.length){const range=document.createRange();range.setStart(part,left);range.collapse(true);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);placed=true;break;}
    left-=part.length;
   }
   if(!placed)throw Error("Caret offset outside paragraph");
   await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
   const selection=getSelection(),check=document.createRange();
   check.selectNodeContents(node);check.setEnd(selection.anchorNode,selection.anchorOffset);
   if(!selection.isCollapsed||check.toString().length!==offset)throw Error("Caret did not settle at requested offset");
  },{text,offset});
 }
 const baseText="Cambio de otra sesión",draftText=baseText+" texto",splitOffset=draftText.length-1;
 await caret(baseText,baseText.length);await page.keyboard.insertText(" texto");
 await editor.getByText(draftText,{exact:true}).waitFor();
 await statusText(page,"Estado de guardado","Cambios pendientes.");
 let structuralRequests=0;
 await page.route(base+"/api/structure",async route=>{structuralRequests++;await route.continue();});
 await page.getByText("Guarde el contenido para habilitar las acciones de bloques.",{exact:true}).waitFor();
 assert.equal(await btn("Insertar bloque").isDisabled(),true);
 assert.equal(await btn("Acciones del bloque").isDisabled(),true);
 // Real keyboard action must also be guarded, independently of the toolbar.
 await caret(draftText,splitOffset);await page.keyboard.press("Enter");
 await page.getByText("Guarde el contenido antes de modificar los bloques.",{exact:true}).waitFor();
 assert.equal(structuralRequests,0);
 assert.equal(await editor.locator("p").count(),1);
 assert.equal(await editor.locator("p").textContent(),draftText);
 const unsaved=await session.readPage("b");
 assert.equal(unsaved.blocks.length,1);assert.equal(unsaved.blocks[0].payload.content.map(s=>s.text).join(""),baseText);
 await btn("Guardar contenido").click();await page.getByText("Contenido guardado en el emulador.",{exact:true}).waitFor();
 assert.equal((await session.readPage("b")).blocks[0].payload.content.map(s=>s.text).join(""),draftText);
 assert.equal(await btn("Insertar bloque").isEnabled(),true);
 await caret(draftText,splitOffset);
 await page.unroute(base+"/api/structure");
 const splitRequest=page.waitForRequest(req=>req.url()===base+"/api/structure"&&req.method()==="POST");
 await page.keyboard.press("Enter");
 const splitOp=(await splitRequest).postDataJSON();assert.equal(splitOp.intent.kind,"split");assert.equal(splitOp.intent.offset,splitOffset);
 await page.getByText("Estructura guardada en el emulador.",{exact:true}).waitFor();
 let snap=await session.readPage("b");assert.equal(snap.blocks.filter(b=>b.status==="active").length,2);assert.equal(snap.structureRevision,2);
 const created=snap.blocks.find(b=>b.id!=="y");assert.equal(created.payload.content.map(s=>s.text).join(""),"o");assert.equal(snap.blocks.find(b=>b.id==="y").payload.content.map(s=>s.text).join(""),draftText.slice(0,-1));
 assert.equal(await editor.count(),1);
 // New generated block accepts content saves. Verify that the
 // structural confirmation restored focus before typing.
 await editor.getByText("o",{exact:true}).waitFor();
 assert.equal(await editor.evaluate(node=>node.contains(document.activeElement)||node===document.activeElement),true);
 await page.keyboard.insertText("Nuevo ");
 await editor.getByText("Nuevo o",{exact:true}).waitFor();
 await btn("Guardar contenido").click();await page.getByText("Contenido guardado en el emulador.",{exact:true}).waitFor();
 snap=await session.readPage("b");assert.equal(snap.blocks.find(b=>b.id===created.id).payload.content.map(x=>x.text).join(""),"Nuevo o");
 async function assertFocusedParagraph(index){
  const paragraph=editor.locator("p").nth(index-1);
  assert.equal(await paragraph.evaluate(node=>{
   const selection=node.ownerDocument.getSelection();
   return !!selection?.isCollapsed&&node.contains(selection.anchorNode)&&node.closest(".tiptap")===node.ownerDocument.activeElement;
  }),true,"Confirmed operation must restore the caret inside its exact paragraph");
 }
 async function action(label,index,count){
  const toggle=btn("Acciones del bloque");
  assert.equal(await toggle.getAttribute("aria-expanded"),"false","Fresh menu must be closed");
  await toggle.click();
  assert.equal(await toggle.getAttribute("aria-expanded"),"true","Menu must stay open after pointer interaction");
  const target=page.getByLabel("Bloque de las acciones",{exact:true});
  await target.waitFor({state:"visible"});assert.match(await target.textContent(),new RegExp("^Bloque "+index+" de "+count+" ·"));
  const command=btn(label);await command.waitFor({state:"visible"});assert.equal(await command.isEnabled(),true);
  const request=page.waitForRequest(req=>req.url()===base+"/api/structure"&&req.method()==="POST");
  await command.click();
  const op=(await request).postDataJSON();
  await page.getByText("Estructura guardada en el emulador.",{exact:true}).waitFor();
  return op.intent;
 }
 const duplicate=await action("Duplicar",2,2);assert.equal(duplicate.kind,"duplicate");assert.equal(duplicate.id,created.id);
 snap=await session.readPage("b");assert.deepEqual(snap.blocks.filter(b=>b.status==="active").map(b=>b.id),["y",created.id,duplicate.newId]);
 await assertFocusedParagraph(3);
 const move=await action("Subir",3,3);assert.equal(move.kind,"move");assert.equal(move.id,duplicate.newId);assert.equal(move.beforeId,created.id);
 snap=await session.readPage("b");assert.equal(snap.structureRevision,4);assert.deepEqual(snap.blocks.filter(b=>b.status==="active").map(b=>b.id),["y",duplicate.newId,created.id]);
 await assertFocusedParagraph(2);
 const archived=await action("Archivar",2,3);assert.equal(archived.id,duplicate.newId);
 snap=await session.readPage("b");assert.deepEqual(snap.blocks.filter(b=>b.status==="trashed").map(b=>b.id),[duplicate.newId]);
 await assertFocusedParagraph(2);
 await page.getByLabel("Bloque archivado",{exact:true}).selectOption(duplicate.newId);
 await btn("Restaurar bloque").click();await page.getByText("Estructura guardada en el emulador.",{exact:true}).waitFor();
 snap=await session.readPage("b");assert.equal(snap.blocks.filter(b=>b.status==="active").length,3);assert.equal(snap.blocks.find(b=>b.id===duplicate.newId).status,"active");
 await btn("Insertar bloque").click();await page.getByText("Estructura guardada en el emulador.",{exact:true}).waitFor();
 assert.equal((await session.readPage("b")).blocks.length,4);
 // Simulate a committed write with a lost response, require explicit read.
 let committed=false;
 await page.route(base+"/api/structure",async route=>{const response=await route.fetch();assert.equal(response.ok(),true);committed=true;await route.abort();});
 await btn("Insertar bloque").click();await page.getByText("Estructura no confirmada. Consulte la versión guardada antes de continuar.",{exact:true}).waitFor();
 assert.equal(committed,true);assert.equal((await session.readPage("b")).blocks.length,5);
 assert.match(await page.getByLabel("Borrador para recuperar").inputValue(),/operationId/);
 await page.unroute(base+"/api/structure");
 await btn("Consultar estructura guardada").click();await page.getByText("Estructura guardada consultada. Revise los bloques antes de continuar.",{exact:true}).waitFor();
 assert.equal(await editor.count(),1);assert.equal((await session.readPage("b")).blocks.length,5);
 await nav.selectOption("a");await editor.getByText("Versión definitiva",{exact:true}).waitFor();await nav.selectOption("b");await editor.getByText("Nuevo o",{exact:true}).first().waitFor();
 // Recovery is opt-in and local only. A second page on this origin can
 // inspect a prior session without applying or sending its contents.
 await nav.selectOption("a");await editor.getByText("Versión definitiva",{exact:true}).waitFor();await auto.uncheck();
 await btn("Activar recuperación local").click();
 await statusText(page,"Estado de recuperación local","Sin borradores locales pendientes.");
 await caret("Versión definitiva","Versión definitiva".length);await page.keyboard.insertText(" borrador local");
 await statusText(page,"Estado de recuperación local","Borrador conservado en este dispositivo.");
 assert.equal((await session.readPage("a")).blocks[0].payload.content.map(s=>s.text).join(""),"Versión definitiva");
 const second=await context.newPage();let recoveryWrites=0;
 second.on("pageerror",e=>errors.push(e.message));
 await second.route("**/*",route=>{
  if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}
  if(route.request().method()==="POST")recoveryWrites++;
  return route.continue();
 });
 await page.close({runBeforeUnload:false});
 await second.goto(base+"/persistent");
 await second.locator(".if-ws-rich-document .tiptap").getByText("Versión definitiva",{exact:true}).waitFor();
 assert.equal(await second.getByLabel("Estado de recuperación local",{exact:true}).textContent(),"Recuperación local desactivada.");
 await second.getByRole("button",{name:"Activar recuperación local",exact:true}).click();
 await second.getByRole("button",{name:"Consultar borradores locales",exact:true}).click();
 const evidence=second.getByLabel("Evidencia local recuperable",{exact:true});await evidence.waitFor();
 assert.match(await evidence.inputValue(),/borrador local/);assert.equal(recoveryWrites,0);
 assert.equal((await session.readPage("a")).blocks[0].payload.content.map(s=>s.text).join(""),"Versión definitiva");
 const secondBtn=name=>second.getByRole("button",{name,exact:true});
 const recoveredPanel=second.getByRole("region",{name:"Comparación de recuperación local"});
 await secondBtn("Comparar borrador recuperado").click();await recoveredPanel.waitFor();
 assert.match(await recoveredPanel.getByLabel("Borrador recuperado",{exact:true}).textContent(),/borrador local/);
 assert.equal(await recoveredPanel.getByLabel("Versión remota actual",{exact:true}).textContent(),"Versión definitiva");
 // Stale remote comparison is displayed again, never silently accepted.
 const beforeRecovery=(await session.readPage("a")).blocks[0];
 await session.saveBlock({operationId:"recovery-external",blockId:beforeRecovery.id,expectedRevision:beforeRecovery.revision,payload:{...beforeRecovery.payload,content:[{...beforeRecovery.payload.content[0],text:"Versión posterior"}]}});
 const externalRevision=beforeRecovery.revision+1,restoredRevision=externalRevision+1;
 await secondBtn("Incorporar borrador al editor").click();await recoveredPanel.getByText(/Las versiones cambiaron/).waitFor();
 assert.equal(recoveryWrites,0);assert.equal(await recoveredPanel.getByLabel("Versión remota actual",{exact:true}).textContent(),"Versión posterior");
 await secondBtn("Incorporar borrador al editor").click();
 await second.locator(".if-ws-rich-document .tiptap").getByText("Versión definitiva borrador local",{exact:true}).waitFor();
 await second.getByText("Borrador incorporado al editor. Confirme el guardado o cancele.",{exact:true}).waitFor();
 assert.equal(recoveryWrites,0);assert.equal((await session.readPage("a")).blocks[0].revision,externalRevision);
 // Keyboard cancellation restores the remote projection and does not POST.
 await secondBtn("Cancelar incorporación").focus();
 await second.keyboard.press("Enter");
 await second.getByText("Incorporación cancelada. La copia original se conserva.",{exact:true}).waitFor();
 await second.locator(".if-ws-rich-document .tiptap").getByText("Versión posterior",{exact:true}).waitFor();
 assert.equal(recoveryWrites,0);
 await secondBtn("Consultar borradores locales").click();
 await secondBtn("Comparar borrador recuperado").click();await recoveredPanel.waitFor();
 await secondBtn("Incorporar borrador al editor").click();
 await second.getByText("Borrador incorporado al editor. Confirme el guardado o cancele.",{exact:true}).waitFor();
 assert.equal(await secondBtn("Guardar contenido").isDisabled(),true);
 await secondBtn("Guardar borrador recuperado").click();
 await second.getByText("Borrador recuperado guardado. La copia original se conserva para revisión.",{exact:true}).waitFor();
 assert.equal(recoveryWrites,1);const recoveredBlock=(await session.readPage("a")).blocks[0];
 assert.equal(recoveredBlock.revision,restoredRevision);assert.equal(recoveredBlock.payload.content.map(s=>s.text).join(""),"Versión definitiva borrador local");
 await statusText(second,"Estado de recuperación local","Sin borradores locales pendientes.");
 await secondBtn("Consultar borradores locales").click();await evidence.waitFor();
 await secondBtn("Revisar eliminación de copia local").click();
 const discard=second.getByRole("region",{name:"Revisión de eliminación local"});await discard.waitFor();
 await discard.getByText(/Todos los borradores de esta copia coinciden/).waitFor();
 assert.match(await discard.getByLabel("Copia completa para conservar",{exact:true}).inputValue(),/borrador local/);
 assert.equal(await secondBtn("Eliminar copia local").isDisabled(),true);
 await secondBtn("Conservar copia local").click();await discard.waitFor({state:"hidden"});
 await secondBtn("Revisar eliminación de copia local").click();await discard.waitFor();
 await discard.getByLabel("Confirmo eliminar toda esta copia local",{exact:true}).check();
 await secondBtn("Eliminar copia local").click();
 await second.getByText("Copia local eliminada. No se modificó Firestore.",{exact:true}).waitFor();
 assert.equal(recoveryWrites,1);assert.equal((await session.readPage("a")).blocks[0].revision,restoredRevision);
 await secondBtn("Consultar borradores locales").click();await second.getByText("No hay copias locales en esta página.",{exact:true}).waitFor();
 // A separate clean tab joins the same consent epoch explicitly.
 const third=await context.newPage();third.on("pageerror",e=>errors.push(e.message));
 await third.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}if(route.request().method()==="POST")recoveryWrites++;return route.continue();});
 await third.goto(base+"/persistent");
 await third.locator(".if-ws-rich-document .tiptap").getByText("Versión definitiva borrador local",{exact:true}).waitFor();
 await third.getByRole("button",{name:"Activar recuperación local",exact:true}).click();
 await statusText(third,"Estado de recuperación local","Sin borradores locales pendientes.");
 await secondBtn("Privacidad de copias locales").click();
 const privacy=second.getByRole("region",{name:"Privacidad de recuperación local"});await privacy.waitFor();
 await secondBtn("Cancelar gestión de privacidad").click();await privacy.waitFor({state:"hidden"});
 assert.equal(await secondBtn("Privacidad de copias locales").evaluate(node=>document.activeElement===node),true);
 await secondBtn("Privacidad de copias locales").click();await privacy.waitFor();
 assert.equal(await secondBtn("Eliminar copias del alcance").isDisabled(),true);
 await privacy.getByLabel("Confirmo mi decisión sobre todas las copias indicadas",{exact:true}).check();
 await secondBtn("Desactivar y conservar copias").click();
 await second.getByText("Copias conservadas. Captura local desactivada.",{exact:true}).waitFor();
 await third.evaluate(()=>window.dispatchEvent(new Event("focus")));
 await statusText(third,"Estado de recuperación local","Autorización local revocada. La captura anterior no puede escribir.");
 await third.getByRole("button",{name:"Activar recuperación local",exact:true}).click();
 await statusText(third,"Estado de recuperación local","Sin borradores locales pendientes.");
 await third.getByRole("button",{name:"Privacidad de copias locales",exact:true}).click();
 await third.getByLabel("Alcance de privacidad local",{exact:true}).selectOption("scope");
 const thirdPrivacy=third.getByRole("region",{name:"Privacidad de recuperación local"});
 await thirdPrivacy.getByLabel("Confirmo mi decisión sobre todas las copias indicadas",{exact:true}).waitFor();
 await third.waitForFunction(()=>!document.querySelector('[aria-label="Confirmo mi decisión sobre todas las copias indicadas"]').disabled);
 await thirdPrivacy.getByLabel("Confirmo mi decisión sobre todas las copias indicadas",{exact:true}).check();
 await third.getByRole("button",{name:"Eliminar copias del alcance",exact:true}).click();
 await third.getByText(/Copias del alcance eliminadas:/).waitFor();
 assert.equal(recoveryWrites,1);assert.equal((await session.readPage("a")).blocks[0].revision,restoredRevision);
 // Revocation while another tab holds a protected draft must not lose
 // the in-memory candidate or silently enable remote autosave.
 await secondBtn("Activar recuperación local").click();
 await statusText(second,"Estado de recuperación local","Sin borradores locales pendientes.");
 await third.getByRole("button",{name:"Activar recuperación local",exact:true}).click();
 await statusText(third,"Estado de recuperación local","Sin borradores locales pendientes.");
 await third.getByLabel("Guardado automático",{exact:true}).uncheck();
 const thirdEditor=third.locator(".if-ws-rich-document .tiptap");
 await thirdEditor.getByText("Versión definitiva borrador local",{exact:true}).evaluate(async node=>{
  node.closest("[contenteditable=true]").focus();const range=document.createRange();range.selectNodeContents(node);range.collapse(false);const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
 });
 await third.keyboard.insertText(" pendiente revocado");
 await statusText(third,"Estado de recuperación local","Borrador conservado en este dispositivo.");
 await secondBtn("Privacidad de copias locales").click();await privacy.waitFor();
 await privacy.getByLabel("Confirmo mi decisión sobre todas las copias indicadas",{exact:true}).check();
 await secondBtn("Eliminar copias del alcance").click();await second.getByText(/Copias del alcance eliminadas:/).waitFor();
 await third.evaluate(()=>window.dispatchEvent(new Event("focus")));
 const emergency=third.getByRole("region",{name:"Salida de recuperación revocada"});await emergency.waitFor();
 assert.match(await emergency.getByLabel("Evidencia de emergencia",{exact:true}).inputValue(),/pendiente revocado/);
 assert.equal(await third.getByRole("button",{name:"Continuar sin recuperación local",exact:true}).isDisabled(),true);
 await emergency.getByLabel("He revisado la evidencia de emergencia",{exact:true}).check();
 await third.getByRole("button",{name:"Continuar sin recuperación local",exact:true}).click();
 await emergency.waitFor({state:"hidden"});assert.equal(await third.getByLabel("Guardado automático",{exact:true}).isChecked(),false);
 await thirdEditor.getByText("Versión definitiva borrador local pendiente revocado",{exact:true}).waitFor();
 assert.equal(recoveryWrites,1);assert.equal((await session.readPage("a")).blocks[0].revision,restoredRevision);
 // With local consent, preserve the exact structural operation before POST.
 await secondBtn("Activar recuperación local").click();
 await statusText(second,"Estado de recuperación local","Sin borradores locales pendientes.");
 const priorStructure=await session.readPage("a");let structuralPosts=0;
 await second.route(base+"/api/structure",async route=>{
  structuralPosts++;const response=await route.fetch();assert.equal(response.ok(),true);await route.abort();
 });
 await secondBtn("Insertar bloque").click();
 await second.getByText("Estructura no confirmada. Consulte la versión guardada antes de continuar.",{exact:true}).waitFor();
 assert.equal(structuralPosts,1);
 const applied=await session.readPage("a");assert.equal(applied.structureRevision,priorStructure.structureRevision+1);
 assert.equal(applied.blocks.length,priorStructure.blocks.length+1);
 await second.close({runBeforeUnload:false});
 const fourth=await context.newPage();let reopenedPosts=0;fourth.on("pageerror",e=>errors.push(e.message));
 await fourth.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}if(route.request().method()==="POST")reopenedPosts++;return route.continue();});
 await fourth.goto(base+"/persistent");
 const fourthBtn=name=>fourth.getByRole("button",{name,exact:true});
 await fourthBtn("Activar recuperación local").click();
 await fourthBtn("Consultar operaciones estructurales locales").click();
 const structuralPanel=fourth.getByRole("region",{name:"Operaciones estructurales locales"});await structuralPanel.waitFor();
 await fourthBtn("Comparar operación con Firestore").click();
 await structuralPanel.getByText(/La estructura actual coincide con el resultado esperado/).waitFor();
 assert.match(await structuralPanel.getByLabel("Evidencia estructural recuperada",{exact:true}).inputValue(),/operationId/);
 assert.equal(await fourthBtn("Retirar evidencia estructural").isDisabled(),true);
 await structuralPanel.getByLabel("Confirmo retirar esta evidencia estructural",{exact:true}).check();
 await fourthBtn("Retirar evidencia estructural").click();
 await structuralPanel.getByText("No hay operaciones estructurales locales pendientes.",{exact:true}).waitFor();
 assert.equal(reopenedPosts,0);assert.deepEqual(await session.readPage("a"),applied);
 // Synthetic composition event is a real browser/IndexedDB integration
 // scenario, not a claim of physical keyboard or OS IME coverage.
 const fourthEditor=fourth.locator(".if-ws-rich-document .tiptap");
 await fourthEditor.getByText("Versión definitiva borrador local",{exact:true}).waitFor();
 await composition(fourthEditor,"compositionstart","");
 await composition(fourthEditor,"compositionupdate","ἐπιστήμη");
 await statusText(fourth,"Estado de candidatos locales","Candidato conservado localmente.");
 assert.equal(reopenedPosts,0);
 await fourth.close({runBeforeUnload:false});
 const fifth=await context.newPage();fifth.on("pageerror",e=>errors.push(e.message));
 await fifth.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}if(route.request().method()==="POST")reopenedPosts++;return route.continue();});
 await fifth.goto(base+"/persistent");
 const fifthBtn=name=>fifth.getByRole("button",{name,exact:true});
 await fifthBtn("Activar recuperación local").click();
 await fifthBtn("Consultar candidatos de edición").click();
 const candidates=fifth.getByRole("region",{name:"Candidatos de edición locales"});await candidates.waitFor();
 assert.match(await candidates.getByLabel("Texto de candidato recuperado",{exact:true}).inputValue(),/ἐπιστήμη/);
 // A3: open review must fit narrow phones, tablet and desktop across
 // profile palettes. Keep exact evidence copyable and controls accessible.
 const layoutSamples=[];
 for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"])for(const width of [320,390,768,1440]){
  await fifth.getByLabel("Apariencia",{exact:true}).selectOption(theme);
  await fifth.getByLabel("Luminosidad",{exact:true}).selectOption(light);
  await fifth.setViewportSize({width,height:900});
  const geometry=await fifth.evaluate(async()=>{
   // Allow ResizeObserver delivery and its coalesced layout frame.
   // Fixed frame count; never poll until the overflow assertion passes.
   for(let frame=0;frame<4;frame++)await new Promise(resolve=>requestAnimationFrame(resolve));
   const panel=document.querySelector('[aria-label="Candidatos de edición locales"]');
   const box=panel.getBoundingClientRect(),bad=[...panel.querySelectorAll("button,select,textarea,label")].filter(el=>el.getClientRects().length).filter(el=>{const r=el.getBoundingClientRect();return r.left<box.left-1||r.right>box.right+1;});
   const viewport=document.documentElement.clientWidth,scroll=document.documentElement.scrollWidth;
   const offenders=[...document.querySelectorAll("#spike,#spike *")].filter(el=>el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return {tag:el.tagName,id:el.id,cls:typeof el.className==="string"?el.className:"",label:el.getAttribute("aria-label"),left:r.left,right:r.right,width:r.width,client:el.clientWidth,scroll:el.scrollWidth};}).filter(r=>r.right>viewport+1||r.left< -1).slice(0,30);
   return {overflow:scroll>viewport+1,bad:bad.length,viewport,scroll,offenders};
  });
  const layoutContext=theme+" "+light+" "+width+" "+JSON.stringify(geometry);
  if(geometry.overflow||geometry.bad){
   // Failure-only measurements. No relaxed assertion; restore every
   // temporary change before reporting the original failure.
   const detail=await fifth.evaluate(async()=>{
    const root=document.querySelector("#spike"),html=document.documentElement;
    const rect=el=>{const r=el.getBoundingClientRect(),c=getComputedStyle(el);return {tag:el.tagName,id:el.id,label:el.getAttribute("aria-label"),cls:typeof el.className==="string"?el.className:"",left:r.left,right:r.right,width:r.width,client:el.clientWidth,scroll:el.scrollWidth,overflowX:c.overflowX,display:c.display,position:c.position,minWidth:c.minWidth,maxWidth:c.maxWidth,boxSizing:c.boxSizing};};
    const width=()=>html.scrollWidth,initial=width(),viewport=html.clientWidth;
    const visible=el=>el.getClientRects().length>0&&getComputedStyle(el).display!=="none";
    const elements=[root,...root.querySelectorAll("*")].filter(visible);
    const internal=elements.map(rect).filter(r=>r.scroll>r.client+1&&r.client>0).slice(0,50);
    const text=[];const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n&&text.length<40;n=walker.nextNode()){
     if(!n.textContent.trim()||!visible(n.parentElement))continue;
     const range=document.createRange();range.selectNodeContents(n);
     for(const r of range.getClientRects())if(r.right>viewport+1||r.left< -1){text.push({parent:rect(n.parentElement),left:r.left,right:r.right,text:n.textContent.slice(0,80)});break;}
    }
    const direct=[...root.children].filter(visible);
    function without(el){
     const old=el.style.getPropertyValue("display"),priority=el.style.getPropertyPriority("display");
     try{el.style.setProperty("display","none","important");return width();}
     finally{if(old)el.style.setProperty("display",old,priority);else el.style.removeProperty("display");void width();}
    }
    const sections=direct.map(el=>({element:rect(el),without:without(el)}));
    const rootRemoved=without(root);
    // Recurse into any direct child whose removal shrinks document
    // overflow; if multiple independent sources, find internal widths.
    const candidates=[];
    for(const el of direct.filter(el=>without(el)<initial)){
     for(const child of [el,...el.querySelectorAll("*")].filter(visible).slice(0,180)){
      const reduced=without(child);if(reduced<initial)candidates.push({element:rect(child),without:reduced});
     }
    }
    const prevX=scrollX,prevY=scrollY;window.scrollTo(10000,prevY);
    await new Promise(resolve=>requestAnimationFrame(resolve));
    const actualScrollX=scrollX;window.scrollTo(prevX,prevY);
    return {initial,viewport,innerWidth,visualViewport:visualViewport?{width:visualViewport.width,scale:visualViewport.scale}:null,actualScrollX,html:rect(html),body:rect(document.body),root:rect(root),focused:rect(document.activeElement),rootRemoved,sections,internal,text,candidates:candidates.slice(0,60),restored:width()};
   });
   console.error("WORKSPACE_LAYOUT_DIAGNOSTIC "+JSON.stringify(detail));
  }
  assert.equal(geometry.overflow,false,layoutContext);assert.equal(geometry.bad,0,layoutContext);
  assert.ok(await fifthBtn("Retirar candidato local").isVisible());layoutSamples.push({theme,light,width});
 }
 assert.equal(layoutSamples.length,32);
 // Resize an already-open review with focused evidence and a selected
 // substring. The layout refresh cannot remount or blur the textarea.
 await fifth.setViewportSize({width:390,height:844});
 const selectedEvidence=candidates.getByLabel("Texto de candidato recuperado",{exact:true});
 const exactEvidence=await selectedEvidence.inputValue();
 await selectedEvidence.evaluate(node=>{node.focus();node.setSelectionRange(0,8);});
 for(const width of [320,390,320,768,390]){
  await fifth.setViewportSize({width,height:844});
  const check=await selectedEvidence.evaluate(async node=>{
   for(let frame=0;frame<4;frame++)await new Promise(resolve=>requestAnimationFrame(resolve));
   return {value:node.value,focused:document.activeElement===node,start:node.selectionStart,end:node.selectionEnd,viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth};
  });
  assert.equal(check.value,exactEvidence);assert.equal(check.focused,true);assert.equal(check.start,0);assert.equal(check.end,8);
  assert.ok(check.scroll<=check.viewport+1,"Focused review resize overflow: "+JSON.stringify({width,viewport:check.viewport,scroll:check.scroll}));
 }
 await fifthBtn("Cerrar candidatos").click();await candidates.waitFor({state:"hidden"});
 await fifthBtn("Consultar candidatos de edición").click();await candidates.waitFor();
 assert.match(await candidates.getByLabel("Texto de candidato recuperado",{exact:true}).inputValue(),/ἐπιστήμη/);
 assert.equal(await fifthBtn("Retirar candidato local").isDisabled(),true);
 await candidates.getByLabel("Confirmo retirar el candidato local",{exact:true}).check();
 await fifthBtn("Retirar candidato local").click();
 await candidates.getByText("No hay candidatos locales.",{exact:true}).waitFor();
 assert.equal(reopenedPosts,0);assert.deepEqual(await session.readPage("a"),applied);
 // A4: revoke while a synthetic IME episode is still open. A deferred
 // check must keep the completed episode even after the account purge.
 const sixth=await context.newPage();sixth.on("pageerror",e=>errors.push(e.message));
 await sixth.route("**/*",route=>{if(!route.request().url().startsWith(base+"/")){outbound.push(route.request().url());return route.abort();}if(route.request().method()==="POST")reopenedPosts++;return route.continue();});
 await sixth.goto(base+"/persistent");
 const sixthBtn=name=>sixth.getByRole("button",{name,exact:true});
 await sixthBtn("Activar recuperación local").click();
 await statusText(sixth,"Estado de recuperación local","Sin borradores locales pendientes.");
 await fifth.getByLabel("Guardado automático",{exact:true}).uncheck();
 const fifthEditor=fifth.locator(".if-ws-rich-document .tiptap");
 await composition(fifthEditor,"compositionstart","");
 await composition(fifthEditor,"compositionupdate","λόγος");
 await statusText(fifth,"Estado de candidatos locales","Candidato conservado localmente.");
 await sixthBtn("Privacidad de copias locales").click();
 const sixthPrivacy=sixth.getByRole("region",{name:"Privacidad de recuperación local"});await sixthPrivacy.waitFor();
 await sixthPrivacy.getByLabel("Confirmo mi decisión sobre todas las copias indicadas",{exact:true}).check();
 await sixthBtn("Eliminar copias del alcance").click();await sixth.getByText(/Copias del alcance eliminadas:/).waitFor();
 await fifth.evaluate(()=>window.dispatchEvent(new Event("focus")));
 const imeEmergency=fifth.getByRole("region",{name:"Salida de recuperación revocada"});
 assert.equal(await imeEmergency.isVisible(),false);
 await composition(fifthEditor,"compositionend","λόγος");
 await imeEmergency.waitFor();
 assert.match(await imeEmergency.getByLabel("Evidencia de emergencia",{exact:true}).inputValue(),/λόγος/);
 await imeEmergency.getByLabel("He revisado la evidencia de emergencia",{exact:true}).check();
 await fifthBtn("Continuar sin recuperación local").click();await imeEmergency.waitFor({state:"hidden"});
 assert.equal(await fifth.getByLabel("Guardado automático",{exact:true}).isChecked(),false);
 assert.equal(reopenedPosts,0);assert.deepEqual(await session.readPage("a"),applied);
 assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);console.log(JSON.stringify({engine,result:"pass",scenario:"Tiptap persistence, structural editing, IndexedDB recovery, consent, uncertain structural and composition recovery, deferred IME revocation"}));
}catch(error){
 const failed=context?.pages()[0];
 if(failed){try{console.error("Persistent browser diagnostics",JSON.stringify(await failed.evaluate(()=>({status:document.querySelector("[aria-label=\"Estado de guardado\"]")?.textContent,feedback:document.getElementById("consult")?.textContent,editor:document.querySelector(".if-ws-rich-document")?.innerText,buttons:[...document.querySelectorAll("button")].map(b=>({label:b.getAttribute("aria-label"),disabled:b.disabled,expanded:b.getAttribute("aria-expanded"),visible:!!b.getClientRects().length})),selection:getSelection()?.toString(),auto:document.getElementById("persistent-autosave")?.checked}))));}catch{/* preserve original failure */}
  if(process.env.RUNNER_TEMP)try{await failed.screenshot({path:path.join(process.env.RUNNER_TEMP,"workspace-validation","persistent-failure.png"),fullPage:true});}catch{/* preserve original failure */}
 }
 throw error;
}finally{await context?.close();await browser?.close();if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}session.close();await trusted.close();await env.cleanup();}
