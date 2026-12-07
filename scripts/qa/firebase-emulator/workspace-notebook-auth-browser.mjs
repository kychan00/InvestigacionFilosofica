// Deferred end-to-end QA: actual browser SDK, Auth Emulator and Firestore rules.
import assert from "node:assert/strict";
import {once} from "node:events";
import {createRequire} from "node:module";
import {randomUUID} from "node:crypto";
import path from "node:path";
import {initializeApp,deleteApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {doc,setDoc,deleteDoc} from "firebase/firestore";
import {openNotebookEmulatorHarness} from "./workspace-notebook-read-emulator.mjs";
import {notebookLoopbackAddress} from "./workspace-notebook-auth-client.mjs";
import {createRichLabServer} from "../workspace-editor-spike/lab-server.mjs";
import {assertFixtureAbsent,assertRetiredNode} from "../workspace-editor-spike/browser-privacy-assertions.mjs";
import {newResearchNote} from "../../../js/research-notes-model.js";
import {runAuthorizedReadingsBrowserScenario} from "./workspace-authorized-readings-browser.mjs";
const projectId="demo-workspace-validation",project="qa-project",otherProject="qa-project-other";
const a=notebookLoopbackAddress(process.env.FIREBASE_AUTH_EMULATOR_HOST),f=notebookLoopbackAddress(process.env.FIRESTORE_EMULATOR_HOST);
const allowedEmulators=new Set(["http://127.0.0.1:"+a.port,"http://127.0.0.1:"+f.port]);
const engine=process.env.WORKSPACE_BROWSER??"chromium";
if(!["chromium","webkit"].includes(engine))throw Error("Unsupported engine");
const require=createRequire(path.resolve(process.env.WORKSPACE_PLAYWRIGHT_ROOT,"package.json"));
const seed=await openNotebookEmulatorHarness(projectId);
const admin=initializeApp({projectId},"notebook-browser-"+randomUUID()),auth=getAuth(admin);
const users=[],password="fixture-"+randomUUID();
let server,browser,context;
try{
 for(const [label,emailVerified] of [["A",true],["B",true],["U",false]]){
  const account=await auth.createUser({email:"qa-"+label.toLowerCase()+"-"+randomUUID()+"@example.invalid",emailVerified,password});
  users.push({label,account});
 }
 await seed.env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  for(const {label,account} of users){
   const base=["users",account.uid,"projects",project],work={id:"w",title:"Obra privada ficticia "+label,authors:[{name:"Autor QA"}],year:1900,type:"book"};
   const note=newResearchNote(work,{type:"quote",body:"Literal privado de cuenta "+label+".",locator:{type:"page",value:"12"}});
   await setDoc(doc(db,...base),{title:"Proyecto QA",status:"active"});
   await setDoc(doc(db,"users",account.uid,"library","w"),work);
   await setDoc(doc(db,...base,"works","w"),work);
   await setDoc(doc(db,...base,"notes","n"),note);
   const other=["users",account.uid,"projects",otherProject];
   await setDoc(doc(db,...other),{title:"Proyecto QA alterno",status:"active"});
   await setDoc(doc(db,...other,"works","w"),{...work,title:"Obra del proyecto alterno "+label});
   await setDoc(doc(db,...other,"notes","n"),newResearchNote(work,{type:"quote",body:"Literal del proyecto alterno "+label+".",locator:{type:"page",value:"8"}}));
  }
 });
 server=await createRichLabServer({authorizedEmulator:true});server.listen(0,"127.0.0.1");await once(server,"listening");
 const origin="http://127.0.0.1:"+server.address().port;
 const response=await fetch(origin+"/notebook-authorized-sdk");
 assert.equal(response.status,200);assert.ok(response.headers.get("content-security-policy").includes("connect-src http://127.0.0.1:"+a.port+" http://127.0.0.1:"+f.port));
 browser=await require("playwright")[engine].launch({headless:true});
 context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:"block"});
 const page=await context.newPage(),errors=[],outbound=[],seen=new Set();
 page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="warning"&&/^Notebook QA login failure (sign-in|auth-observer|verified-lease|project-read|surface-mount) (READ_ONLY|NOT_FOUND|CONFLICT|OFFLINE|LIMIT|INVALID|SESSION_ENDED|UNCLASSIFIED)$/.test(m.text()))console.log(m.text());});
 await context.route("**/*",route=>{
  const dest=new URL(route.request().url()).origin;
  if(dest===origin||allowedEmulators.has(dest)){seen.add(dest);return route.continue();}
  outbound.push(dest);return route.abort();
 });
 const btn=name=>page.getByRole("button",{name,exact:true});
 const editor=page.locator(".if-ws-rich-document .tiptap");
 const article=page.getByRole("article",{name:"Contenido de consulta"});
 const status=page.locator("#consult");
 async function login(user,{initial=false}={}){
  if(initial){await page.goto(origin+"/notebook-authorized-sdk");await page.getByText("Ingrese una cuenta ficticia del emulador.",{exact:true}).waitFor({timeout:20000});}
  await btn("Iniciar sesión de emulador").waitFor();
  await page.getByLabel("Correo ficticio de QA").fill(user.account.email);
  await page.getByLabel("Contraseña ficticia de QA").fill(password);
  await btn("Iniciar sesión de emulador").click();
 }
 async function inspect(){
  await btn("Buscar referencias autorizadas").click();
  await page.getByLabel("Categoría de referencias").selectOption("notes");
  await page.getByLabel("Resultado de referencia").selectOption("note:n");
  await btn("Consultar referencia seleccionada").click();
 }
 await login(users[2],{initial:true});await status.getByText("Sesión verificada no disponible.",{exact:true}).waitFor({timeout:20000});
 assert.equal(await editor.count(),0);assert.equal(await article.count(),0);
 await login(users[0]);await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 await editor.waitFor();const original=await editor.elementHandle();
 await editor.locator("p").first().click();await page.keyboard.press("End");await page.keyboard.insertText(" Borrador QA.");
 const draft=await editor.innerText();
 await inspect();await article.getByText("Literal privado de cuenta A.",{exact:true}).waitFor();
 assert.equal(await page.getByText("Literal privado de cuenta B.",{exact:true}).count(),0);
 const privateNode=await article.elementHandle(),mode=page.getByLabel("Abrir en",{exact:true});
 for(const presentation of ["inline","side","modal","full","inline"]){
  await mode.selectOption(presentation);
  assert.equal(await article.evaluate((n,p)=>n===p,privateNode),true);
  assert.equal(await editor.evaluate((n,p)=>n===p,original),true);
 }
 // Real browser network interruption; the local editor stays available.
 await context.setOffline(true);
 await status.getByText("Sin conexión. Consultas retiradas; borrador local disponible.",{exact:true}).waitFor({timeout:20000});
 assert.equal(await article.count(),0);await assertRetiredNode(privateNode);
  await assertFixtureAbsent(page,["Literal privado de cuenta A.","Obra privada ficticia A"]);
 assert.equal(await btn("Buscar referencias autorizadas").isDisabled(),true);
 assert.equal(await btn("Actualizar lectura autorizada").isDisabled(),true);
 assert.equal(await editor.evaluate((n,p)=>n===p,original),true);assert.equal(await editor.innerText(),draft);
 await context.setOffline(false);
 await status.getByText("Conexión disponible. Actualice la lectura para volver a consultar.",{exact:true}).waitFor({timeout:20000});
 assert.equal(await btn("Buscar referencias autorizadas").isDisabled(),true);
 await btn("Actualizar lectura autorizada").click();
 await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 await inspect();await article.getByText("Literal privado de cuenta A.",{exact:true}).waitFor();
 const reconnectedArticle=await article.elementHandle();
  await mode.selectOption("inline");
 await btn("Cerrar sesión de prueba").click();
 await status.getByText("Sesión cerrada. El borrador permanece aislado en memoria.",{exact:true}).waitFor();
 await assertRetiredNode(privateNode);
  await assertRetiredNode(reconnectedArticle,{detached:true});await reconnectedArticle.dispose();
 assert.equal(await article.count(),0);
 assert.equal(await btn("Buscar referencias autorizadas").count(),0);
 assert.equal(await editor.count(),0);assert.equal(await page.getByText("Borrador QA.",{exact:false}).count(),0);
 await assertRetiredNode(original,{detached:true});
  await assertFixtureAbsent(page,["Literal privado de cuenta A.","Obra privada ficticia A","Borrador QA."]);
 await privateNode.dispose();await original.dispose();
 const navigationCount=await page.evaluate(()=>performance.getEntriesByType("navigation").length);
 // New owner in the same browser document, never the old editor/model.
 await login(users[1]);await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 await inspect();await article.getByText("Literal privado de cuenta B.",{exact:true}).waitFor();
 assert.equal(await page.getByText("Literal privado de cuenta A.",{exact:true}).count(),0);
 assert.ok(!(await editor.innerText()).includes("Borrador QA."));
 await btn("Cerrar consulta").click();await btn("Cerrar sesión de prueba").click();
 await status.getByText("Sesión cerrada. El borrador permanece aislado en memoria.",{exact:true}).waitFor();
 await login(users[0]);await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 assert.equal(await editor.innerText(),draft);assert.equal(await page.evaluate(()=>performance.getEntriesByType("navigation").length),navigationCount);
 // Actual emulator claim downgrade with forced token refresh while IME is active.
 await editor.locator("p").first().click();
 await editor.evaluate(node=>{
  node.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true,cancelable:true,data:""}));
  node.dispatchEvent(new CompositionEvent("compositionupdate",{bubbles:true,cancelable:true,data:"未確定 QA A"}));
 });
 await page.getByText("Componiendo texto…",{exact:true}).waitFor();
 const revokedEditor=await editor.elementHandle();
 await auth.updateUser(users[0].account.uid,{emailVerified:false});
 await btn("Renovar token de prueba").evaluate(node=>node.click());
 await status.getByText("Autorización terminada. Borrador aislado; vuelva a autenticar su cuenta.",{exact:true}).waitFor({timeout:30000});
 assert.equal(await editor.count(),0);await assertRetiredNode(revokedEditor,{detached:true});await revokedEditor.dispose();
  await assertFixtureAbsent(page,["Borrador QA.","未確定 QA A"]);
 await login(users[1]);await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 assert.equal(await page.locator('textarea[aria-label="Evidencia de edición interrumpida"]').count(),0);
 assert.ok(!(await editor.innerText()).includes("Borrador QA."));
 await btn("Cerrar sesión de prueba").click();
 await status.getByText("Sesión cerrada. El borrador permanece aislado en memoria.",{exact:true}).waitFor();
 await auth.updateUser(users[0].account.uid,{emailVerified:true});
 await login(users[0]);await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 assert.equal(await editor.innerText(),draft);
 const recoveryField=page.getByLabel("Evidencia de edición interrumpida",{exact:true});
  assert.ok((await recoveryField.inputValue()).includes("未確定 QA A"));
  const recoveryNode=await recoveryField.elementHandle();
 await btn("Descartar evidencia de recuperación").click();
  assert.equal(await recoveryNode.evaluate(n=>n.value),"");await recoveryNode.dispose();
  await assertFixtureAbsent(page,["未確定 QA A"]);
 assert.equal(await page.locator('textarea[aria-label="Evidencia de edición interrumpida"]').count(),0);
 // Same owner and identical note ID, different project and draft.
 await inspect();await article.getByText("Literal privado de cuenta A.",{exact:true}).waitFor();
 const oldScopeArticle=await article.elementHandle(),oldScopeEditor=await editor.elementHandle();
 await page.getByLabel("Abrir en",{exact:true}).selectOption("inline");
 await btn("Cambiar proyecto de prueba").click();
 await page.getByRole("heading",{name:"Proyecto de prueba B",exact:true}).waitFor();
 await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 await assertRetiredNode(oldScopeArticle,{detached:true});await assertRetiredNode(oldScopeEditor,{detached:true});
  await assertFixtureAbsent(page,["Literal privado de cuenta A.","Borrador QA."]);
 assert.ok(!(await editor.innerText()).includes("Borrador QA."));
 await editor.locator("p").first().click();await page.keyboard.press("End");await page.keyboard.insertText(" Borrador alterno.");
 await inspect();await article.getByText("Literal del proyecto alterno A.",{exact:true}).waitFor();
 assert.equal(await page.getByText("Literal privado de cuenta A.",{exact:true}).count(),0);
 await page.getByLabel("Abrir en",{exact:true}).selectOption("inline");await btn("Cambiar proyecto de prueba").click();
 await page.getByRole("heading",{name:"Proyecto de prueba A",exact:true}).waitFor();
 await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 assert.equal(await editor.innerText(),draft);await oldScopeArticle.dispose();await oldScopeEditor.dispose();
 // A second tab in the SAME browser context must not inherit auth or drafts.
 const tab=await context.newPage();tab.on("pageerror",e=>errors.push(e.message));
 // Context route covers this tab before its first navigation.
 await tab.goto(origin+"/notebook-authorized-sdk");
 await tab.getByText("Ingrese una cuenta ficticia del emulador.",{exact:true}).waitFor({timeout:20000});
 assert.equal(await tab.locator(".tiptap").count(),0);
 await tab.getByLabel("Correo ficticio de QA").fill(users[0].account.email);
 await tab.getByLabel("Contraseña ficticia de QA").fill(password);
 await tab.getByRole("button",{name:"Iniciar sesión de emulador",exact:true}).click();
 await tab.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 const tabEditor=tab.locator(".if-ws-rich-document .tiptap");
 assert.ok(!(await tabEditor.innerText()).includes("Borrador QA."));
 await tabEditor.locator("p").first().click();await tab.keyboard.press("End");await tab.keyboard.insertText(" Segunda pestaña.");
 assert.equal(await editor.innerText(),draft);
 await tab.getByRole("button",{name:"Cerrar sesión de prueba",exact:true}).click();
 await tab.getByText("Sesión cerrada. El borrador permanece aislado en memoria.",{exact:true}).waitFor();
 assert.equal(await editor.innerText(),draft);
 await inspect();await article.getByText("Literal privado de cuenta A.",{exact:true}).waitFor();
 const deletedProjectArticle=await article.elementHandle(),deletedProjectEditor=await editor.elementHandle();
  await tab.close();
 // Explicit project deletion denies a refresh and does not display the parked draft on login.
 const rootPath=["users",users[0].account.uid,"projects",project];
 await seed.env.withSecurityRulesDisabled(async ctx=>deleteDoc(doc(ctx.firestore(),...rootPath)));
 await page.getByLabel("Abrir en",{exact:true}).selectOption("inline");
 await btn("Actualizar lectura autorizada").click();
 await status.getByText("Autorización terminada. Borrador aislado; vuelva a autenticar su cuenta.",{exact:true}).waitFor({timeout:30000});
 assert.equal(await editor.count(),0);assert.equal(await article.count(),0);
 await assertRetiredNode(deletedProjectArticle,{detached:true});await assertRetiredNode(deletedProjectEditor,{detached:true});
  await deletedProjectArticle.dispose();await deletedProjectEditor.dispose();
  await assertFixtureAbsent(page,["Literal privado de cuenta A.","Borrador QA."]);
  await login(users[0]);await status.getByText("Sesión verificada no disponible.",{exact:true}).waitFor({timeout:30000});
  await assertFixtureAbsent(page,["Literal privado de cuenta A.","Borrador QA."]);
 assert.equal(await editor.count(),0);
 await seed.env.withSecurityRulesDisabled(async ctx=>setDoc(doc(ctx.firestore(),...rootPath),{title:"Proyecto QA",status:"active"}));
 await login(users[0]);await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});
 assert.equal(await editor.innerText(),draft);
 // Preserve the complete original scenario before exercising the opt-in route.
 await page.close();
 await runAuthorizedReadingsBrowserScenario({context,origin,seed,auth,users,password,project,otherProject,errors});
 assert.deepEqual(outbound,[]);assert.deepEqual(errors,[]);
 for(const endpoint of allowedEmulators)assert.ok(seen.has(endpoint),"Expected actual emulator traffic");
 console.log(JSON.stringify({engine,result:"pass",scenario:"authorized notebook SDK browser and opt-in readings, owner isolation, reconciliation and local cleanup"}));
}finally{
 await context?.close();await browser?.close();
 if(server){server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
 try{
  await seed.env.withSecurityRulesDisabled(async ctx=>{
   const db=ctx.firestore();
   for(const {account} of users){
    const base=["users",account.uid,"projects",project];
    const other=["users",account.uid,"projects",otherProject];
    for(const p of [[...base,"notes","n"],[...base,"works","w"],base,[...other,"notes","n"],[...other,"works","w"],other,["users",account.uid,"library","w"]])await deleteDoc(doc(db,...p));
   }
  });
 }finally{try{await Promise.all(users.map(({account})=>auth.deleteUser(account.uid)));}finally{await deleteApp(admin);await seed.close();}}
}
