// Deferred manual browser evidence. No production network, CI hook or remote data.
import assert from "node:assert/strict";
import {once} from "node:events";
import {createRequire} from "node:module";
import path from "node:path";
import {createRichLabServer} from "./lab-server.mjs";
import {assertFixtureAbsent,assertRetiredNode} from "./browser-privacy-assertions.mjs";
import {exerciseReadingView} from "./reading-browser-scenario.mjs";
const require=createRequire(process.env.WORKSPACE_PLAYWRIGHT_ROOT?path.resolve(process.env.WORKSPACE_PLAYWRIGHT_ROOT,"package.json"):import.meta.url);
const {chromium,webkit}=require("playwright"),engine=process.env.WORKSPACE_BROWSER??"chromium";
if(!["chromium","webkit"].includes(engine))throw new Error("Unsupported engine");
const server=await createRichLabServer();server.listen(0,"127.0.0.1");await once(server,"listening");
const base="http://127.0.0.1:"+server.address().port;
let browser,context;
try{
  browser=await ({chromium,webkit}[engine]).launch({headless:true});
  context=await browser.newContext({viewport:{width:1800,height:1000},serviceWorkers:"block"});
  const page=await context.newPage(),errors=[],outbound=[];
  page.on("pageerror",e=>errors.push(e.message));
  await context.route("**/*",route=>{if(new URL(route.request().url()).origin!==base){outbound.push(route.request().url());return route.abort();}return route.continue();});
  const btn=name=>page.getByRole("button",{name,exact:true});
  const editor=page.locator(".if-ws-rich-document .tiptap");
  const nav=page.getByRole("navigation",{name:"Mesa de trabajo"});
  const overflow=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1));
  await page.goto(base+"/shell");
  await nav.getByRole("button",{name:"Páginas",exact:true}).click();
  await page.getByLabel("Ámbito de páginas",{exact:true}).selectOption("project:demo-art");
  await page.getByLabel("Título de la nueva página").fill("Documento de continuidad");await btn("Nueva página").click();
  await editor.waitFor();await btn("Insertar bloque").click();
  await page.keyboard.insertText("Ética y razón");
  await editor.getByText("Ética y razón",{exact:true}).waitFor();
  const identity=await editor.elementHandle();
  await btn("Vincular referencia").click();await page.getByLabel("Clase de referencia").selectOption("citationRef");
  await page.getByLabel("Referencia disponible").selectOption("demo-citation");await btn("Vincular referencia seleccionada").click();
  await editor.getByText("Fragmento inventado exclusivamente para probar la captura de citas.",{exact:true}).waitFor();
  await editor.getByRole("button",{name:"Consultar origen",exact:true}).click();
  const menu=page.getByLabel("Abrir en",{exact:true});
  for(const mode of ["inline","side","modal","full","inline"]){
    await menu.selectOption(mode);
    assert.equal(await editor.evaluate((node,previous)=>node===previous&&node.isConnected,identity),true);
    assert.equal(await editor.count(),1);
    await overflow();
  }
  await btn("Cerrar consulta").click();assert.equal(await editor.evaluate((node,previous)=>node===previous,identity),true);
  for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"]){
    await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);
    await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
    for(const width of [390,768,1440]){await page.setViewportSize({width,height:900});await overflow();assert.equal(await editor.evaluate((node,previous)=>node===previous,identity),true);}
  }
  await page.setViewportSize({width:1440,height:900});
  await btn("Usar editor de texto alternativo").click();assert.equal(await editor.count(),0);
  const native=page.getByRole("textbox",{name:"Párrafo 1",exact:true});assert.equal(await native.inputValue(),"Ética y razón");
  await native.fill("Ética práctica");
  await btn("Usar Tiptap").click();await editor.getByText("Ética práctica",{exact:true}).waitFor();
  assert.equal(await editor.count(),1);
  await btn("Deshacer cambio").click();await editor.getByText("Ética y razón",{exact:true}).waitFor();
  await nav.getByRole("button",{name:"Mi mesa",exact:true}).click();assert.equal(await editor.count(),0);
  await nav.getByRole("button",{name:"Páginas",exact:true}).click();await editor.getByText("Ética y razón",{exact:true}).waitFor();
  assert.equal(await editor.count(),1);
  await page.getByLabel("Tipo de bloque",{exact:true}).selectOption("list");
  await btn("Insertar bloque").click();
  await page.keyboard.insertText("Primero");await page.keyboard.press("Enter");await page.keyboard.insertText("Segundo");
  await editor.locator("ul > li").filter({hasText:"Segundo"}).waitFor();
  await btn("Aumentar sangría").click();
  assert.equal(await editor.locator("ul ul li").textContent(),"Segundo");
  await btn("Reducir sangría").click();assert.equal(await editor.locator("ul ul").count(),0);
  await page.getByLabel("Tipo de lista",{exact:true}).selectOption("ordered");assert.equal(await editor.locator("ol > li").count(),2);
  await btn("Deshacer cambio").click();assert.equal(await editor.locator("ul > li").count(),2);
  await page.getByLabel("Tipo de bloque",{exact:true}).selectOption("todo");await btn("Insertar bloque").click();await page.keyboard.insertText("Leer");
  const task=editor.getByRole("checkbox",{name:"Completar tarea"});await task.check();assert.equal(await task.isChecked(),true);
  await btn("Deshacer cambio").click();assert.equal(await task.isChecked(),false);
  await page.getByLabel("Tipo de bloque",{exact:true}).selectOption("heading");await btn("Insertar bloque").click();await page.keyboard.insertText("Capítulo");
  await page.getByLabel("Nivel de encabezado",{exact:true}).selectOption("3");assert.equal(await editor.locator("h3").textContent(),"Capítulo");
  await page.getByLabel("Tipo de bloque",{exact:true}).selectOption("paragraph");await btn("Insertar bloque").click();
  const paste=async(plain,html)=>editor.evaluate((node,{plain,html})=>{
    const event=new Event("paste",{bubbles:true,cancelable:true});
    Object.defineProperty(event,"clipboardData",{value:{getData:type=>type==="text/plain"?plain:html}});
    node.dispatchEvent(event);
  },{plain,html});
  await paste("Fragmento académico","<strong>Fragmento</strong> <em>académico</em>");
  await editor.locator("strong").filter({hasText:"Fragmento"}).waitFor();
  await editor.locator("em").filter({hasText:"académico"}).waitFor();
  await btn("Deshacer cambio").click();assert.equal(await editor.getByText("Fragmento académico",{exact:true}).count(),0);
  await paste("Texto seguro","<img src=https://example.invalid/x onerror=alert(1)><b>Texto seguro</b><script>alert(1)</script>");
  await editor.getByText("Texto seguro",{exact:true}).waitFor();assert.equal(await editor.locator("img,script,iframe").count(),0);
  await paste("Enlace inseguro",'<a href="javascript:alert(1)">Enlace inseguro</a>');
  assert.equal(await editor.locator('a[href^="javascript:"]').count(),0);
  await overflow();assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  await identity.dispose();
  // Separate opt-in notebook fixture; normal shell and persistent editor stay V1.
  await page.goto(base+"/notebook");await editor.waitFor();
  const notebookEditor=await editor.elementHandle();
  const paragraph=editor.locator("p").filter({hasText:"Fenomenología"}).first();
  await paragraph.click();await page.keyboard.press("Home");await page.keyboard.press("Shift+ArrowRight");
  const selected=await page.evaluate(()=>getSelection().toString());assert.ok(selected.length>0);
  const openCapture=async()=>{
    await btn("Buscar referencias").click();
    await page.getByLabel("Categoría de referencias",{exact:true}).selectOption("citations");
    await page.getByLabel("Buscar en mi investigación",{exact:true}).fill("traductor");
    await page.getByLabel("Resultado de referencia",{exact:true}).selectOption("capture:notebook-quote");
    await btn("Revisar cita seleccionada").click();
  };
  // Search cancellation, pagination, empty state and stale anchor.
  await btn("Buscar referencias").click();
  const searchField=page.getByLabel("Buscar en mi investigación",{exact:true}),categoryField=page.getByLabel("Categoría de referencias",{exact:true}),targetField=page.getByLabel("Resultado de referencia",{exact:true});
  await categoryField.selectOption("works");await searchField.fill("paginacion");
  await page.getByText("Resultados 1–20 de 25",{exact:true}).waitFor();
  await btn("Resultados siguientes").click();await page.getByText("Resultados 21–25 de 25",{exact:true}).waitFor();
  assert.equal(await targetField.locator("option").count(),6);await targetField.selectOption("workLibrary:fixture-work-25");
  await btn("Resultados anteriores").click();assert.equal(await targetField.inputValue(),"");
  await searchField.fill("no existe esta referencia");await page.getByText("No hay referencias coincidentes.",{exact:true}).waitFor();
  assert.equal(await btn("Vincular referencia seleccionada").isDisabled(),true);
  await searchField.press("Escape");assert.equal(await page.evaluate(()=>getSelection().toString()),selected);
  await btn("Buscar referencias").click();assert.equal(await searchField.inputValue(),"");assert.equal(await categoryField.inputValue(),"all");
  await categoryField.selectOption("works");await searchField.fill("Obra histórica ficticia");await targetField.selectOption("workProject:notebook-work");
  // Edit the document deliberately while the picker stays open.
  await paragraph.click();await page.keyboard.press("End");await page.keyboard.insertText(" cambio");
  assert.equal(await btn("Vincular referencia seleccionada").isDisabled(),true);
  await page.getByRole("region",{name:"Referencias de mi investigación"}).getByText("El documento cambió. Cierre y vuelva a elegir el lugar de inserción.",{exact:true}).waitFor();
  await btn("Cancelar búsqueda de referencias").click();
  await btn("Deshacer cambio").click();
  await paragraph.click();await page.keyboard.press("Home");await page.keyboard.press("Shift+ArrowRight");
  assert.equal(await page.evaluate(()=>getSelection().toString()),selected);
  await openCapture();
  const reviewPanel=page.getByRole("region",{name:"Revisión de cita académica"});
  await reviewPanel.getByText("Traductor: Traductor ficticio",{exact:true}).waitFor();
  assert.equal(await editor.getByText("λόγος — cita histórica ficticia.",{exact:true}).count(),0);
  await btn("Cancelar revisión de cita").click();
  assert.equal(await page.evaluate(()=>getSelection().toString()),selected);
  assert.equal(await editor.evaluate(el=>el.contains(document.activeElement)),true);
  await btn("Buscar referencias").click();
  const picker=page.getByRole("region",{name:"Referencias de mi investigación"});
  for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"]){
    await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});await overflow();}
  }
  await page.getByLabel("Categoría de referencias",{exact:true}).selectOption("citations");
  await page.getByLabel("Resultado de referencia",{exact:true}).selectOption("capture:notebook-quote");
  await btn("Revisar cita seleccionada").click();
  for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"]){
    await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
    for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});await overflow();}
  }
  await btn("Volver a referencias").click();await picker.waitFor();
  assert.equal(await page.getByLabel("Resultado de referencia",{exact:true}).inputValue(),"capture:notebook-quote");
  await btn("Revisar cita seleccionada").click();
  await btn("Confirmar e insertar cita").click();
  await editor.getByText("λόγος — cita histórica ficticia.",{exact:true}).waitFor();
  assert.equal(await editor.getByText("Cita ficticia inmutable.",{exact:true}).count(),1);
  assert.equal(await editor.evaluate((node,previous)=>node===previous&&node.isConnected,notebookEditor),true);
  assert.equal(await page.evaluate(()=>getSelection().toString()),selected);
  assert.equal(await editor.evaluate(el=>el.contains(document.activeElement)),true);
  await page.keyboard.insertText("X");await editor.getByText("λόγος — cita histórica ficticia.",{exact:true}).waitFor();
  await btn("Deshacer cambio").click();await btn("Deshacer cambio").click();
  assert.equal(await editor.getByText("λόγος — cita histórica ficticia.",{exact:true}).count(),0);
  await btn("Rehacer cambio").click();await editor.getByText("λόγος — cita histórica ficticia.",{exact:true}).waitFor();
  await overflow();assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  await paragraph.click();await btn("Buscar referencias").click();
  await page.getByLabel("Categoría de referencias",{exact:true}).selectOption("works");
  await page.getByLabel("Buscar en mi investigación",{exact:true}).fill("Obra histórica ficticia");
   await page.getByLabel("Resultado de referencia",{exact:true}).selectOption("workProject:notebook-work");
  await btn("Vincular referencia seleccionada").click();
  await editor.locator(".if-ws-reference-card").filter({has:page.getByRole("button",{name:"Consultar origen",exact:true})}).getByText("Obra histórica ficticia",{exact:true}).waitFor();
  assert.equal(await editor.evaluate((node,previous)=>node===previous&&node.isConnected,notebookEditor),true);
  await overflow();assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  // The new read-only consultation moves the same node, never the editor.
  await page.setViewportSize({width:1440,height:900});
  const historical=editor.locator(".if-ws-reference-card").filter({has:page.getByRole("button",{name:"Consultar evidencia histórica",exact:true})});
  await historical.getByRole("button",{name:"Consultar evidencia histórica",exact:true}).click();
  const consultation=page.getByRole("article",{name:"Contenido de consulta"});
  await consultation.waitFor();
  assert.equal(await consultation.locator("blockquote").textContent(),"λόγος — cita histórica ficticia.");
  const consultationNode=await consultation.elementHandle();
  const presentation=page.getByLabel("Abrir en",{exact:true});
  await page.setViewportSize({width:320,height:900});
  await btn("Volver al trabajo").waitFor();assert.equal(await presentation.inputValue(),"side");
  assert.equal(await consultation.evaluate((node,previous)=>node===previous&&node.isConnected,consultationNode),true);await overflow();
  await page.setViewportSize({width:1440,height:900});await btn("Cerrar consulta").waitFor();
  for(const mode of ["inline","side","modal","full","inline"]){
    await presentation.selectOption(mode);
    assert.equal(await consultation.evaluate((node,previous)=>node===previous&&node.isConnected,consultationNode),true);
    assert.equal(await editor.evaluate((node,previous)=>node===previous&&node.isConnected,notebookEditor),true);
    assert.equal(await editor.count(),1);await overflow();
  }
  await btn("Cerrar consulta").click();assert.equal(await consultation.count(),0);
  const linkedWork=editor.locator(".if-ws-reference-card").filter({hasText:"Obra histórica ficticia"}).filter({has:page.getByRole("button",{name:"Consultar origen",exact:true})});
  await linkedWork.getByRole("button",{name:"Consultar origen",exact:true}).click();
  await consultation.getByText("Lectura del proyecto",{exact:true}).waitFor();
  await presentation.selectOption("full");await btn("Volver al trabajo").click();
  assert.equal(await editor.evaluate((node,previous)=>node===previous&&node.isConnected,notebookEditor),true);
  // Insert a live note reference, distinguish it from the historical citation.
  await paragraph.click();await btn("Buscar referencias").click();
  await categoryField.selectOption("notes");await targetField.selectOption("note:notebook-quote");await btn("Vincular referencia seleccionada").click();
  await editor.locator(".if-ws-reference-card").filter({has:page.getByText("Obra histórica ficticia",{exact:true})}).getByRole("button",{name:"Consultar nota vinculada",exact:true}).click();
  await consultation.getByText("Nota viva · contenido actual",{exact:true}).waitFor();
  const liveNode=await consultation.elementHandle();
  await btn("Simular edición de nota").click();
  await consultation.getByText("Nota ficticia actualizada.",{exact:true}).waitFor();
  assert.equal(await consultation.evaluate((node,previous)=>node===previous,liveNode),true);
  await btn("Simular retirada de nota").click();
  await consultation.getByText("El vínculo se conserva.",{exact:true}).waitFor();
  assert.equal(await consultation.getByText("Nota ficticia actualizada.",{exact:true}).count(),0);
  await btn("Cerrar consulta").click();
  await historical.getByRole("button",{name:"Consultar evidencia histórica",exact:true}).click();
  await btn("Simular retirada de lectura").click();
  await consultation.getByText("La lectura original ya no está disponible.",{exact:true}).waitFor();
  await consultation.getByText("La nota de origen ya no está disponible.",{exact:true}).waitFor();
  assert.equal(await consultation.locator("blockquote").textContent(),"λόγος — cita histórica ficticia.");
  await btn("Simular pérdida de ámbito de consulta").click();
  await page.getByText("Consulta cerrada: el registro o su ámbito ya no está disponible.",{exact:true}).waitFor();
  assert.equal(await consultation.count(),0);
  assert.equal(await editor.evaluate((node,previous)=>node===previous&&node.isConnected,notebookEditor),true);
  await liveNode.dispose();await consultationNode.dispose();await overflow();assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  await notebookEditor.dispose();
  assert.equal((await fetch(base+"/notebook-authorized-sdk")).status,404);
  assert.equal((await fetch(base+"/authorized-notebook-sdk-client.js")).status,404);
  await page.goto(base+"/notebook-authorized");await page.setViewportSize({width:1440,height:900});
  await editor.waitFor();const authorizedEditor=await editor.elementHandle();
  await page.getByText("Lectura de prueba confirmada. Solo consulta.",{exact:true}).waitFor();
  await editor.locator("p").first().click();await page.keyboard.press("End");await page.keyboard.insertText(" Borrador conservado.");
  const draft=await editor.innerText();
  const authorizedPicker=page.getByRole("region",{name:"Referencias de mi investigación"});
  async function inspectAuthorized(key,category){
    await btn("Buscar referencias autorizadas").click();
    await authorizedPicker.getByLabel("Categoría de referencias").selectOption(category);
    await authorizedPicker.getByLabel("Resultado de referencia").selectOption(key);
    await btn("Consultar referencia seleccionada").click();
    await consultation.waitFor();
  }
  await inspectAuthorized("note:n","notes");
  await consultation.getByText("Literal privado ficticio QA.",{exact:true}).waitFor();
  const authorizedArticle=await consultation.elementHandle();
  for(const mode of ["inline","side","modal","full","side"]){
    await presentation.selectOption(mode);
    assert.equal(await consultation.evaluate((node,previous)=>node===previous,authorizedArticle),true);
    assert.equal(await editor.evaluate((node,previous)=>node===previous,authorizedEditor),true);
    assert.equal(await editor.count(),1);await overflow();
  }
  await page.setViewportSize({width:320,height:900});await btn("Volver al trabajo").waitFor();await overflow();
  await page.setViewportSize({width:1440,height:900});await btn("Cerrar consulta").waitFor();
  await btn("Simular edición de nota autorizada").click();
  await page.getByText("Lectura de prueba confirmada. Solo consulta.",{exact:true}).waitFor();
  assert.equal(await consultation.count(),0);await assertRetiredNode(authorizedArticle);
   await assertFixtureAbsent(page,["Literal privado ficticio QA."]);
  await inspectAuthorized("capture:n","citations");
  await consultation.getByText("Literal privado ficticio QA actualizado.",{exact:true}).waitFor();
  await consultation.getByText("Fragmento actual · captura histórica no habilitada",{exact:true}).waitFor();
   const refreshedArticle=await consultation.elementHandle();
   await btn("Cerrar consulta").click();
   await assertRetiredNode(refreshedArticle,{detached:true});await refreshedArticle.dispose();
  await btn("Buscar referencias autorizadas").click();
  await authorizedPicker.getByLabel("Categoría de referencias").selectOption("notes");
   await authorizedPicker.getByLabel("Resultado de referencia").selectOption("note:n");
   // Role locators intentionally exclude hidden regions. Inspect the retained DOM
   // independently of visibility so a concealed but uncleared record fails QA.
   const retainedPicker=page.locator('section.if-ws-unified-picker[aria-label="Referencias de mi investigación"]');
   const retainedResults=retainedPicker.locator('select[aria-label="Resultado de referencia"]');
   const retainedCategory=retainedPicker.locator('select[aria-label="Categoría de referencias"]');
   const retainedSearch=retainedPicker.locator('input[type="search"]');
   assert.equal(await retainedPicker.count(),1);
   assert.equal(await retainedPicker.isVisible(),true);
   assert.ok((await retainedPicker.locator(".if-ws-unified-preview").textContent()).includes("Literal privado ficticio QA actualizado."));
   assert.equal(await retainedResults.count(),1);
   assert.equal(await retainedResults.locator('option[value="note:n"]').count(),1);
   assert.equal(await retainedCategory.locator("option").count(),5);
   await retainedSearch.fill("Literal privado ficticio QA actualizado");
   await retainedResults.selectOption("note:n");
   assert.equal(await retainedSearch.inputValue(),"Literal privado ficticio QA actualizado");
   await retainedSearch.evaluate(input=>input.dispatchEvent(new CompositionEvent("compositionstart",{bubbles:true,data:""})));
   await btn("Simular fin de sesión autorizada").click();
   await page.getByText("Consulta y resultados retirados.",{exact:true}).waitFor();
   assert.equal(await retainedPicker.count(),1);
   assert.equal(await retainedPicker.isVisible(),false);
   assert.equal(await retainedResults.count(),1);
   assert.equal(await retainedResults.locator("option").count(),0);
   assert.equal(await retainedCategory.locator("option").count(),5);
   assert.equal(await retainedCategory.inputValue(),"all");
   assert.equal(await retainedPicker.locator(".if-ws-unified-preview").textContent(),"");
   assert.equal(await retainedSearch.inputValue(),"");
   // A late IME event on a hidden picker must not restore the private query.
   await retainedSearch.evaluate(input=>{input.value="Consulta tardía QA";input.dispatchEvent(new CompositionEvent("compositionend",{bubbles:true,data:"Consulta tardía QA"}));});
   assert.equal(await retainedSearch.inputValue(),"");
   assert.equal(await retainedResults.locator("option").count(),0);
   assert.equal(await retainedPicker.locator(".if-ws-unified-preview").textContent(),"");
  assert.equal(await btn("Buscar referencias autorizadas").isDisabled(),true);
   await assertFixtureAbsent(page,["Nota autorizada ficticia","Obra autorizada ficticia","Literal privado ficticio QA actualizado","Consulta tardía QA"]);
  assert.equal(await editor.innerText(),draft);
  assert.equal(await editor.evaluate((node,previous)=>node===previous,authorizedEditor),true);
  await authorizedArticle.dispose();await authorizedEditor.dispose();
  await overflow();assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  await exerciseReadingView({page,base,overflow});
  await page.goto(base+"/notebook-authorized?reading-edit=1");
  await page.setViewportSize({width:1440,height:900});
  const readRegion=page.getByRole("region",{name:"Lecturas de mi investigación",exact:true});
  const editRegion=page.getByRole("region",{name:"Edición autorizada de seguimiento",exact:true});
  await readRegion.getByRole("button",{name:"Editar seguimiento",exact:true}).click();
  const readingEditor=await page.locator(".if-ws-rich-document .tiptap").elementHandle();
  await editRegion.getByLabel("Página actual",{exact:true}).fill("101");await editRegion.getByLabel("Total de páginas",{exact:true}).fill("100");
  await editRegion.getByRole("button",{name:"Guardar seguimiento",exact:true}).click();
  await editRegion.getByText("Revise las páginas y los datos del seguimiento.",{exact:true}).waitFor();
  await editRegion.getByLabel("Página actual",{exact:true}).fill("30");
  await btn("Simular cambio concurrente").click();await editRegion.getByRole("button",{name:"Guardar seguimiento",exact:true}).click();
  await readRegion.waitFor({state:"detached"});
  await editRegion.getByRole("button",{name:"Revisar estado actual",exact:true}).click();
  await editRegion.getByText("El estado actual difiere de la intención.",{exact:true}).waitFor();
  await editRegion.getByRole("button",{name:"Editar desde estado actual",exact:true}).click();
  assert.equal(await editRegion.getByLabel("Página actual",{exact:true}).inputValue(),"60");
  await editRegion.getByLabel("Página actual",{exact:true}).fill("75");await btn("Simular pérdida de confirmación").click();
  await editRegion.getByRole("button",{name:"Guardar seguimiento",exact:true}).click();await editRegion.getByRole("button",{name:"Revisar estado actual",exact:true}).click();
  await editRegion.getByText("No se ha establecido el resultado histórico de la operación.",{exact:true}).waitFor();
  await editRegion.getByText("El estado actual coincide con la intención.",{exact:true}).waitFor();
  assert.equal(await editRegion.getByRole("button",{name:"Editar desde estado actual",exact:true}).count(),0);
  for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"])for(const width of [320,768,1440]){
   await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
   await page.setViewportSize({width,height:900});await overflow();
  }
  await editRegion.getByRole("button",{name:"Cerrar revisión",exact:true}).click();
  assert.equal(await page.locator(".if-ws-rich-document .tiptap").evaluate((n,p)=>n===p,readingEditor),true);await readingEditor.dispose();
  await readRegion.getByText("Página 75 de 100 · 75 %",{exact:true}).waitFor();
  await readRegion.getByRole("button",{name:"Editar seguimiento",exact:true}).click();
  const retiredField=await editRegion.getByLabel("Página actual",{exact:true}).elementHandle();
  await btn("Simular fin de sesión autorizada").click();
  assert.equal(await retiredField.evaluate(n=>n.value),"");await retiredField.dispose();assert.equal(await editRegion.count(),0);
  assert.deepEqual(errors,[]);assert.deepEqual(outbound,[]);
  console.log(JSON.stringify({engine,result:"pass",scenario:"Tiptap shell continuity, fallback, local notebook capture and reading plan"}));
}finally{await context?.close();await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
