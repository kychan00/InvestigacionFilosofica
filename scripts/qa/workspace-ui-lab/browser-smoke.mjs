import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire } from "node:module";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createLabServer } from "./server.mjs";

const require = createRequire(process.env.WORKSPACE_PLAYWRIGHT_ROOT
  ? path.resolve(process.env.WORKSPACE_PLAYWRIGHT_ROOT, "package.json") : import.meta.url);
const { chromium, webkit } = require("playwright");
const engines = { chromium, webkit };
const requested = process.env.WORKSPACE_BROWSER || "chromium";
if (!Object.hasOwn(engines, requested)) throw new Error("Unsupported browser");
const evidenceDir = process.env.WORKSPACE_EVIDENCE_DIR || "artifacts/workspace-ui-lab";
const themes = ["default", "territory", "marginalia", "observatory"];
const widths = [320, 390, 768, 1024, 1440];
const evidence = { engine: requested, cases: [], failures: [] };
const server = createLabServer();
let browser, context, page;
server.listen(0, "127.0.0.1");
await once(server, "listening");
const base = "http://127.0.0.1:" + server.address().port;
const modeMenu = () => page.locator(".if-ui-presentation-view select");
const note = () => page.getByRole("textbox", {name:"Nota sintética editable"});
const draft = () => page.getByRole("textbox", {name:"Borrador sintético"});
const btn = name => page.getByRole("button",{name,exact:true});
const indicator = () => page.locator("#lab-controls > p");
const mode = async (wanted, effective=wanted) => {
  await page.waitForFunction(({wanted,effective}) =>
    document.querySelector("#lab-controls > p")?.textContent ===
      "Solicitado: "+wanted+" · efectivo: "+effective, {wanted,effective});
};
const noOverflow = async () => {
  const dims=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,viewport:document.documentElement.clientWidth}));
  assert.ok(dims.scroll <= dims.viewport+1, JSON.stringify(dims));
};
const lock = async expected => {
  const locked=await page.evaluate(()=>document.documentElement.style.getPropertyValue("overflow")==="hidden");
  assert.equal(locked, expected,"Scroll lock mismatch");
};
const close = async () => {
  await btn("Cerrar consulta").or(btn("Volver al trabajo")).click();
  await page.waitForFunction(()=>document.querySelector("#lab-controls > p")?.textContent==="Sin consulta activa");
  await lock(false);
};
const width = async () => page.locator(".if-ui-presentation-host").evaluate(n=>n.getBoundingClientRect().width);
async function runCase(name, fn) {
  try { await fn(); evidence.cases.push({name,result:"pass"}); }
  catch (error) {
    evidence.failures.push({name,message:String(error?.message||error)});
    await mkdir(evidenceDir,{recursive:true});
    if(page) await page.screenshot({path:path.join(evidenceDir,requested+"-failure.png"),fullPage:true}).catch(()=>{});
    throw error;
  }
}

try {
  browser=await engines[requested].launch({headless:true});
  evidence.version=browser.version();
  context=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce"});
  page=await context.newPage();
  page.setDefaultTimeout(8000);
  const errors=[], outbound=[];
  page.on("pageerror",error=>errors.push(String(error.message)));
  await page.route("**/*",route=>{
    if(!route.request().url().startsWith(base+"/")){
      outbound.push(route.request().url()); return route.abort();
    }
    return route.continue();
  });
  await page.goto(base+"/");
  await page.locator("#lab-results").getByText("Laboratorio listo.",{exact:false}).waitFor();
  for(const theme of themes) for(const light of ["light","dark"]) for(const w of widths) {
    await runCase(theme+" / "+light+" / "+w,async()=>{
      await page.setViewportSize({width:w,height:w<600?800:900});
      await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);
      await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
      const initial="Texto sintético "+theme+" "+light+" "+w;
      await draft().fill(initial);
      await btn("Panel derecho").click();
      const effective=(await width())>=816?"side":"full";
      await mode("side",effective);
      await noOverflow(); await lock(false);
      await note().fill("Nota modificada "+w);
      await modeMenu().selectOption("modal"); await mode("modal");
      await lock(true); await noOverflow();
      assert.equal(await note().inputValue(),"Nota modificada "+w);
      await modeMenu().selectOption("inline"); await mode("inline");
      await lock(false); await noOverflow();
      assert.equal(await draft().inputValue(),initial);
      assert.equal(await note().inputValue(),"Nota modificada "+w);
      await modeMenu().selectOption("full"); await mode("full");
      await noOverflow();
      assert.equal(await note().inputValue(),"Nota modificada "+w);
      await close();
      assert.equal(await draft().inputValue(),initial);
    });
  }
  await runCase("Resize preserves requested side and restores it",async()=>{
    await page.setViewportSize({width:1440,height:900});
    await btn("Panel derecho").click(); await mode("side");
    await note().fill("Nota conservada");
    await page.setViewportSize({width:390,height:800}); await mode("side","full");
    assert.equal(await note().inputValue(),"Nota conservada");
    await page.setViewportSize({width:1440,height:900}); await mode("side");
    assert.equal(await note().inputValue(),"Nota conservada"); await close();
  });
  await runCase("Dirty guard and Escape",async()=>{
    await btn("Modal").click(); await mode("modal");
    await page.getByRole("checkbox",{name:"Bloquear cambio y cierre (simula edición pendiente)"}).check();
    await modeMenu().selectOption("full"); await mode("modal");
    await page.keyboard.press("Escape"); await mode("modal"); await lock(true);
    await page.getByRole("checkbox",{name:"Bloquear cambio y cierre (simula edición pendiente)"}).uncheck();
    await page.keyboard.press("Escape");
    await page.waitForFunction(()=>document.querySelector("#lab-controls > p")?.textContent==="Sin consulta activa");
    await lock(false);
    assert.equal(await draft().evaluate(n=>n===document.activeElement),true);
  });
  await runCase("Confirmation, focus and scroll restoration",async()=>{
    await btn("Abrir confirmación").click();
    const dialog=page.getByRole("dialog",{name:"Confirmar operación ficticia"});
    await dialog.waitFor(); await lock(true);
    assert.equal(await dialog.getByRole("button",{name:"Cancelar",exact:true}).evaluate(n=>n===document.activeElement),true);
    await page.keyboard.press("Escape"); await dialog.waitFor({state:"hidden"});
    await lock(false);
    assert.equal(await btn("Abrir confirmación").evaluate(n=>n===document.activeElement),true);
  });
  await runCase("Latest async request and isolated failure",async()=>{
    await btn("Simular error").click();
    await page.getByText("Fallo simulado: la mesa sigue disponible.",{exact:false}).waitFor();
    await btn("Consulta tardía").click(); await mode("inline");
    // Wait for the intentionally delayed loader to resolve, then verify only one view.
    await page.waitForTimeout(400);
    assert.equal(await note().count(),1);
    await close();
  });
  await runCase("50 repeated modal cycles",async()=>{
    await btn("Ejecutar 50 ciclos").click();
    await page.getByText("Comprobaciones sintéticas:",{exact:false}).waitFor();
    await lock(false); await noOverflow();
  });
  await page.goto(base+"/shell");
  await page.getByRole("heading",{name:"Mi mesa",exact:true}).waitFor();
  for(const theme of themes) for(const light of ["light","dark"]) for(const w of [390,768,1440]) {
    await runCase("Shell / "+theme+" / "+light+" / "+w,async()=>{
      await page.setViewportSize({width:w,height:900});
      await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);
      await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
      await page.getByRole("button",{name:"Ver proyectos",exact:true}).click();
      await page.getByRole("heading",{name:"Proyectos",exact:true}).waitFor();
      await page.getByRole("button",{name:"Abrir Arte y sociedad",exact:true}).click();
      await page.getByRole("heading",{name:"Autonomía estética",exact:true}).waitFor();
      await page.getByRole("button",{name:"Consultar Fuente de ejemplo",exact:true}).click();
      await page.locator(".if-ui-presentation-view").waitFor();
      await modeMenu().selectOption("modal");
      await page.getByRole("dialog",{name:"Fuente de ejemplo"}).waitFor();
      await lock(true);await noOverflow();
      await modeMenu().selectOption("inline");
      await page.locator(".if-ws-inline .if-ui-presentation-view").waitFor();
      await lock(false);
      await btn("Cerrar consulta").click();
      await page.getByRole("heading",{name:"Autonomía estética",exact:true}).waitFor();
      await btn("Consultar cuaderno").click();
      await page.getByRole("heading",{name:"Cuaderno",exact:true}).waitFor();
      if(w<1024)await btn("Mostrar navegación").click();
      await page.getByRole("navigation",{name:"Mesa de trabajo"}).getByRole("button",{name:"Mi mesa",exact:true}).click();
      await page.getByRole("heading",{name:"Mi mesa",exact:true}).waitFor();
      await noOverflow();await lock(false);
    });
  }
  await runCase("Native editor text, identity, IME and theme continuity",async()=>{
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("navigation",{name:"Mesa de trabajo"}).getByRole("button",{name:"Páginas",exact:true}).click();
    await page.getByLabel("Título de la nueva página").fill("Página sintética");
    await btn("Nueva página").click();
    await btn("Insertar bloque").click();
    const input=page.getByRole("textbox",{name:"Párrafo 1",exact:true});
    const id=await input.locator("..").getAttribute("data-block-id");
    await input.fill("Fenomenología 🙂 <script>");
    await btn("Deshacer cambio").click();assert.equal(await input.inputValue(),"");
    await btn("Rehacer cambio").click();assert.equal(await input.inputValue(),"Fenomenología 🙂 <script>");
    await input.dispatchEvent("compositionstart");
    await input.fill("Ética y razón");
    await page.getByRole("navigation",{name:"Mesa de trabajo"}).getByRole("button",{name:"Mi mesa",exact:true}).click();
    assert.equal(await input.count(),1);
    await input.dispatchEvent("compositionend");
    await page.getByLabel("Apariencia",{exact:true}).selectOption("territory");
    await page.setViewportSize({width:390,height:800});await noOverflow();
    assert.equal(await input.inputValue(),"Ética y razón");
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole("navigation",{name:"Mesa de trabajo"}).getByRole("button",{name:"Mi mesa",exact:true}).click();
    await page.getByRole("navigation",{name:"Mesa de trabajo"}).getByRole("button",{name:"Páginas",exact:true}).click();
    assert.equal(await input.inputValue(),"Ética y razón");
    assert.equal(await input.locator("..").getAttribute("data-block-id"),id);
    const node=await input.elementHandle();
    await btn("Consultar fuente ficticia").click();await page.locator(".if-ui-presentation-view").waitFor();
    await modeMenu().selectOption("inline");assert.equal(await input.evaluate((n,old)=>n===old,node),true);
    await modeMenu().selectOption("modal");await lock(true);await btn("Cerrar consulta").click();await lock(false);
    assert.equal(await input.inputValue(),"Ética y razón");await node.dispose();
    await btn("Acciones del bloque 1").click();await btn("Duplicar bloque 1").click();
    await btn("Acciones del bloque 1").click();await btn("Bajar bloque 1").click();
    assert.equal(await page.getByRole("textbox",{name:"Párrafo 2",exact:true}).locator("..").getAttribute("data-block-id"),id);
    await btn("Deshacer cambio").click();assert.equal(await input.locator("..").getAttribute("data-block-id"),id);
    await btn("Deshacer cambio").click();assert.equal(await page.getByRole("textbox",{name:/Párrafo [12]/}).count(),1);
    await btn("Rehacer cambio").click();await btn("Rehacer cambio").click();
    assert.equal(await page.getByRole("textbox",{name:"Párrafo 2",exact:true}).locator("..").getAttribute("data-block-id"),id);
    const second=page.getByRole("textbox",{name:"Párrafo 2",exact:true});
    await second.fill("Otra idea");await second.press("Control+z");assert.equal(await second.inputValue(),"Ética y razón");
    await second.press("Control+Shift+z");assert.equal(await second.inputValue(),"Otra idea");
    await noOverflow();
  });
  await runCase("Native editor selection, marks and explicit slash command",async()=>{
    const second=page.getByRole("textbox",{name:"Párrafo 2",exact:true});
    await second.fill("Ética y razón");
    await second.evaluate(n=>{n.focus();n.setSelectionRange(0,5);n.dispatchEvent(new Event("select"));});
    await btn("Negrita").click();
    assert.equal(await page.locator(".if-ws-formatted-preview .if-ws-mark-bold").textContent(),"Ética");
    assert.equal(await second.inputValue(),"Ética y razón");
    await btn("Deshacer cambio").click();assert.equal(await page.locator(".if-ws-formatted-preview .if-ws-mark-bold").count(),0);
    await btn("Rehacer cambio").click();assert.equal(await page.locator(".if-ws-formatted-preview .if-ws-mark-bold").textContent(),"Ética");
    await btn("Insertar bloque").click();
    const third=page.getByRole("textbox",{name:"Párrafo 3",exact:true});await third.fill("/");
    await page.getByLabel("Tipo de bloque",{exact:true}).selectOption("heading");
    await btn("Convertir / en bloque").click();
    await page.getByRole("textbox",{name:"Encabezado 3",exact:true}).waitFor();
    const level=page.getByLabel("Nivel de encabezado 3",{exact:true});await level.selectOption("1");
    await btn("Deshacer cambio").click();assert.equal(await level.inputValue(),"2");
    await btn("Rehacer cambio").click();assert.equal(await level.inputValue(),"1");
    await btn("Deshacer cambio").click();await btn("Deshacer cambio").click();assert.equal(await third.inputValue(),"/");
    await page.setViewportSize({width:768,height:900});await noOverflow();
    await page.setViewportSize({width:390,height:800});await noOverflow();
  });
  await runCase("Scoped reference picker and immutable citation preview",async()=>{
    await page.setViewportSize({width:1440,height:900});
    await page.getByLabel("Ámbito de páginas",{exact:true}).selectOption("project:demo-art");
    await page.getByLabel("Título de la nueva página").fill("Destino local");await btn("Nueva página").click();
    await page.getByLabel("Título de la nueva página").fill("Investigación sintética");await btn("Nueva página").click();
    await btn("Vincular referencia").click();
    await page.getByLabel("Clase de referencia").selectOption("citationRef");
    await page.getByLabel("Referencia disponible").selectOption("demo-citation");
    await btn("Vincular referencia seleccionada").click();
    const citation=page.locator(".if-ws-reference-card");
    await citation.getByText("Fragmento inventado exclusivamente para probar la captura de citas.").waitFor();
    await btn("Consultar origen 1").click();await page.locator(".if-ui-presentation-view").waitFor();
    await modeMenu().selectOption("inline");await btn("Cerrar consulta").click();
    await btn("Deshacer cambio").click();assert.equal(await citation.count(),0);
    await btn("Rehacer cambio").click();assert.equal(await citation.count(),1);
    await btn("Vincular referencia").click();
    await page.getByLabel("Clase de referencia").selectOption("noteRef");
    await page.getByLabel("Referencia disponible").selectOption("demo-note");
    await btn("Vincular referencia seleccionada").click();
    assert.equal(await page.locator(".if-ws-reference-card").count(),2);
    await btn("Vincular referencia").click();
    await page.getByLabel("Referencia disponible").selectOption({label:"Destino local · Destino local"});
    await btn("Vincular referencia seleccionada").click();
    await btn("Abrir página vinculada").click();await page.getByRole("heading",{name:"Destino local",exact:true}).waitFor();
    await page.getByLabel("Ámbito de páginas",{exact:true}).selectOption("project:demo-ethics");
    await page.getByLabel("Título de la nueva página").fill("Otro ámbito");await btn("Nueva página").click();
    await btn("Vincular referencia").click();await page.getByLabel("Clase de referencia").selectOption("citationRef");
    assert.equal(await btn("Vincular referencia seleccionada").isDisabled(),true);
    await page.setViewportSize({width:390,height:800});await noOverflow();await btn("Cancelar referencia").click();
  });
  await runCase("Native editor resume selection, literal paste and draft recovery",async()=>{
    await page.setViewportSize({width:1440,height:900});
    await page.getByLabel("Ámbito de páginas",{exact:true}).selectOption("personal");
    await page.getByLabel("Título de la nueva página").fill("Continuidad local");await btn("Nueva página").click();
    await btn("Insertar bloque").click();
    const input=page.getByRole("textbox",{name:"Párrafo 1",exact:true});await input.fill("Ética y razón");
    await input.evaluate(n=>{n.focus();n.setSelectionRange(0,5,"backward");n.dispatchEvent(new Event("select"));});
    const navigation=page.getByRole("navigation",{name:"Mesa de trabajo"});
    await navigation.getByRole("button",{name:"Mi mesa",exact:true}).click();
    await navigation.getByRole("button",{name:"Páginas",exact:true}).click();
    await btn("Continuar escritura").click();
    assert.deepEqual(await input.evaluate(n=>[n.selectionStart,n.selectionEnd,n.selectionDirection]),[0,5,"backward"]);
    await input.evaluate(n=>{
      const data={getData:type=>type==="text/plain"?"<img onerror=alert(1)>":"<img src=x onerror=alert(1)>"};
      const event=new Event("paste",{bubbles:true,cancelable:true});Object.defineProperty(event,"clipboardData",{value:data});n.dispatchEvent(event);
    });
    assert.equal(await input.inputValue(),"<img onerror=alert(1)> y razón");
    await btn("Deshacer cambio").click();assert.equal(await input.inputValue(),"Ética y razón");
    await input.fill("漢".repeat(12000));
    await page.getByRole("region",{name:"Borrador pendiente"}).waitFor();
    await navigation.getByRole("button",{name:"Mi mesa",exact:true}).click();
    await navigation.getByRole("button",{name:"Páginas",exact:true}).click();
    assert.equal(await input.inputValue(),"漢".repeat(12000));
    await btn("Seleccionar borrador para copiar").click();
    assert.equal(await input.evaluate(n=>n.selectionEnd),12000);
    await btn("Restaurar texto aplicado").click();assert.equal(await input.inputValue(),"漢".repeat(12000));
    await btn("Confirmar descarte del borrador").click();assert.equal(await input.inputValue(),"Ética y razón");
    await page.setViewportSize({width:390,height:800});await noOverflow();
  });
  await runCase("Embedded profile read composition, scoped navigation and owner retirement",async()=>{
    await page.setViewportSize({width:1440,height:900});
    await page.goto(base+"/profile");
    await page.getByText("Perfil listo",{exact:true}).waitFor();
    const root=page.locator(".if-ws-profile-shell");
    const menu=btn("Mostrar navegación");
    await menu.waitFor({state:"visible"});
    await btn("Ver proyectos").click();
    const second=page.locator("article").filter({has:page.getByRole("heading",{name:"Segundo Alfa",exact:true})});
    await second.getByRole("button",{name:"Más herramientas"}).click();
    await second.getByRole("button",{name:"Consultar obras",exact:true}).click();
    await page.getByText("Obra Alfa q",{exact:true}).waitFor();
    await page.getByText("Proyecto · Segundo Alfa",{exact:true}).waitFor();
    await btn("Regresar").click();
    await second.getByRole("button",{name:"Más herramientas"}).click();
    await second.getByRole("button",{name:"Consultar notas",exact:true}).click();
    await page.getByText("Consulta pendiente",{exact:true}).waitFor();
    await btn("Cambiar cuenta ficticia").click();
    await page.getByText("Perfil listo",{exact:true}).waitFor();
    await btn("Liberar consulta pendiente").click();
    await btn("Ver proyectos").click();
    await page.getByRole("heading",{name:"Proyecto Beta",exact:true}).waitFor();
    assert.equal(await root.getByText("Alfa",{exact:false}).count(),0);
    const beta=page.locator("article").filter({has:page.getByRole("heading",{name:"Proyecto Beta",exact:true})});
    await beta.getByRole("button",{name:"Más herramientas"}).click();
    await beta.getByRole("button",{name:"Consultar notas",exact:true}).click();
    await page.getByText("Literal Beta <b>texto</b>",{exact:true}).waitFor();
    assert.equal(await root.locator("blockquote b").count(),0);
    await page.setViewportSize({width:320,height:800});await noOverflow();
    await btn("Mostrar navegación").click();
    await btn("Biblioteca").click();
    await page.getByRole("heading",{name:"Biblioteca Beta",exact:true}).waitFor();
    await noOverflow();
    await btn("Cerrar sesión ficticia").click();
    await page.getByText("Perfil retirado",{exact:true}).waitFor();
    assert.equal(await root.count(),0);
    assert.equal(await page.locator("#shell-mount").textContent(),"");
  });
  await runCase("Project cards keep mobile actions compact and discoverable",async()=>{
    await page.setViewportSize({width:390,height:844});
    await page.goto(base+"/profile");
    await page.getByText("Perfil listo",{exact:true}).waitFor();
    await btn("Ver proyectos").click();
    const project=page.locator(".if-ws-project-card").first();
    assert.equal(await project.getByRole("button",{name:"Consultar obras",exact:true}).count(),0);
    assert.equal(await project.getByRole("button",{name:"Escribir páginas",exact:true}).count(),1);
    await noOverflow();
    await mkdir(evidenceDir,{recursive:true});
    await page.screenshot({path:path.join(evidenceDir,requested+"-project-mobile.png"),fullPage:true});
    await project.getByRole("button",{name:"Más herramientas"}).click();
    assert.equal(await project.getByRole("button",{name:"Consultar obras",exact:true}).count(),1);
    await noOverflow();
  });
  await runCase("Profile pages use existing editor, confirmed save and navigation guard",async()=>{
    await page.setViewportSize({width:1440,height:900});
    await page.goto(base+"/profile");
    await page.getByText("Perfil listo",{exact:true}).waitFor();
    await btn("Ver proyectos").click();
    const project=page.locator("article").filter({has:page.getByRole("heading",{name:"Proyecto Alfa",exact:true})});
    await project.getByRole("button",{name:"Escribir páginas",exact:true}).click();
    await page.getByText("Seleccione o cree una página.",{exact:true}).waitFor();
    await page.getByLabel("Título de la nueva página").fill("Reflexión filosófica");
    await btn("Nueva página").click();
    await page.getByText("Página creada y confirmada.",{exact:true}).waitFor();
    await btn("Insertar bloque").click();
    await page.getByText("Estructura guardada.",{exact:true}).waitFor();
    const text=page.getByRole("textbox",{name:"Párrafo 1",exact:true});
    await text.fill("El sentido del ser <b>literal</b>");
    await btn("Regresar").click();
    assert.equal(await text.inputValue(),"El sentido del ser <b>literal</b>");
    await btn("Guardar cambios").click();
    await page.getByText("Cambios guardados y confirmados.",{exact:true}).waitFor();
    await btn("Regresar").click();
    await project.getByRole("button",{name:"Escribir páginas",exact:true}).click();
    await btn("Reflexión filosófica").click();
    await text.waitFor();
    assert.equal(await text.inputValue(),"El sentido del ser <b>literal</b>");
    await btn("Cerrar sesión ficticia").click();
    await page.getByText("Perfil retirado",{exact:true}).waitFor();
    assert.equal(await text.count(),0);
  });
  await runCase("Release bundle mounts Tiptap in profile and saves canonical content",async()=>{
    await page.setViewportSize({width:1440,height:900});
    await page.goto(base+"/profile-rich");
    await page.getByText("Perfil listo",{exact:true}).waitFor();
    await btn("Ver proyectos").click();
    const project=page.locator("article").filter({has:page.getByRole("heading",{name:"Proyecto Alfa",exact:true})});
    await project.getByRole("button",{name:"Escribir páginas",exact:true}).click();
    await page.getByText("Seleccione o cree una página.",{exact:true}).waitFor();
    await page.getByLabel("Título de la nueva página").fill("Ensayo");
    await btn("Nueva página").click();
    await page.getByText("Página creada y confirmada.",{exact:true}).waitFor();
    await btn("Insertar bloque").click();
    await page.getByText("Estructura guardada.",{exact:true}).waitFor();
    const editor=page.locator(".if-ws-rich-editor .tiptap");
    await editor.waitFor();
    await editor.click();await page.keyboard.insertText("La razón y la experiencia");
    await btn("Guardar cambios").click();
    await page.getByText("Cambios guardados y confirmados.",{exact:true}).waitFor();
    await btn("Regresar").click();
    await project.getByRole("button",{name:"Escribir páginas",exact:true}).click();
    await btn("Ensayo").click();await editor.waitFor();
    assert.equal((await editor.textContent()).trim(),"La razón y la experiencia");
    await page.setViewportSize({width:320,height:800});await noOverflow();
    await btn("Cerrar sesión ficticia").click();assert.equal(await editor.count(),0);
  });
  await runCase("No runtime exceptions or external requests",async()=>{
    assert.deepEqual(errors,[]);
    assert.deepEqual(outbound,[]);
  });
  console.log(JSON.stringify({engine:requested,passed:evidence.cases.length,failed:0}));
} finally {
  await context?.close().catch(()=>{});
  await browser?.close().catch(()=>{});
  server.closeAllConnections();
  await new Promise(resolve=>server.close(resolve));
  await mkdir(evidenceDir,{recursive:true});
  await writeFile(path.join(evidenceDir,requested+".json"),JSON.stringify(evidence,null,2)+"\n");
}
