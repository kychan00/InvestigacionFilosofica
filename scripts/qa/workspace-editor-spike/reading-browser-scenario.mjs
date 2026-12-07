import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
export async function exerciseReadingView({page,base,overflow}){
 await page.setViewportSize({width:1440,height:900});await page.goto(base+"/readings");
 const editor=page.locator(".if-ws-rich-document .tiptap");await editor.waitFor();
 const editorNode=await editor.elementHandle();
 await editor.locator("p").first().click();await page.keyboard.press("End");await page.keyboard.insertText(" Continuidad QA.");
 const draft=await editor.innerText();
 const region=page.getByRole("region",{name:"Lecturas de mi investigación"});
 const row=title=>region.getByRole("article",{name:title,exact:true});
 const primary=row("Ontología ficticia");
 await primary.getByText("Página 30 de 200 · 15 %",{exact:true}).waitFor();
 await region.getByLabel("Filtrar clasificación",{exact:true}).selectOption("secondary");
 assert.equal(await primary.count(),0);assert.equal(await row("Comentario crítico ficticio").count(),1);
 await region.getByLabel("Filtrar clasificación",{exact:true}).selectOption("all");
 await region.getByLabel("Buscar lectura",{exact:true}).fill("fenomenologia");
 assert.equal(await row("Fenomenología ficticia").count(),1);assert.equal(await primary.count(),0);
 await region.getByLabel("Buscar lectura",{exact:true}).fill("");
 await primary.getByRole("button",{name:"Editar seguimiento",exact:true}).click();
 const form=region.getByRole("region",{name:"Editar seguimiento de lectura"});
 await form.getByLabel("Página actual",{exact:true}).fill("201");
 await form.getByRole("button",{name:"Guardar seguimiento",exact:true}).click();
 await form.getByText("Revise las páginas y los datos del seguimiento.",{exact:true}).waitFor();
 await form.getByLabel("Página actual",{exact:true}).fill("60");
 await region.getByLabel("Filtrar estado",{exact:true}).selectOption("toRead");
 assert.equal(await form.getByLabel("Página actual",{exact:true}).inputValue(),"60");
 await region.getByLabel("Filtrar estado",{exact:true}).selectOption("all");
 await primary.getByRole("button",{name:"Consultar bibliografía",exact:true}).click();
 const article=page.getByRole("article",{name:"Contenido de consulta",exact:true});await article.waitFor();
 await article.getByText("Traductora QA",{exact:true}).waitFor();const node=await article.elementHandle();
 for(const mode of ["inline","side","modal","full","inline"]){
  await page.getByLabel("Abrir en",{exact:true}).selectOption(mode);
  assert.equal(await article.evaluate((n,p)=>n===p,node),true);
  assert.equal(await editor.evaluate((n,p)=>n===p&&n.isConnected,editorNode),true);
  assert.equal(await editor.count(),1);await overflow();
 }
 await page.getByRole("button",{name:"Cerrar consulta",exact:true}).click();
 assert.equal(await node.evaluate(n=>n.textContent),"");await node.dispose();
 assert.equal(await form.getByLabel("Página actual",{exact:true}).inputValue(),"60");
 await form.getByRole("button",{name:"Guardar seguimiento",exact:true}).click();
 await primary.getByText("Página 60 de 200 · 30 %",{exact:true}).waitFor();
 await primary.getByRole("button",{name:"Editar seguimiento",exact:true}).click();
 await form.getByLabel("Total de páginas",{exact:true}).fill("");
 await form.getByRole("button",{name:"Guardar seguimiento",exact:true}).click();
 await primary.getByText("Página 60 · extensión sin registrar",{exact:true}).waitFor();
 await page.getByRole("button",{name:"Preparar bibliografía",exact:true}).click();
 const reviewPanel=page.getByRole("region",{name:"Exportación bibliográfica",exact:true});
 await reviewPanel.getByLabel("Seleccionar · Registro bibliográfico · Ontología ficticia",{exact:true}).check();
 await reviewPanel.getByLabel("Seleccionar · Ficha privada · Ontología ficticia",{exact:true}).check();
 await reviewPanel.getByLabel("Seleccionar · Registro bibliográfico · Fenomenología ficticia",{exact:true}).check();
 await reviewPanel.getByLabel("Seleccionar · Captura histórica · Edición histórica ficticia",{exact:true}).check();
 await reviewPanel.getByRole("button",{name:"Revisar selección",exact:true}).click();
 const historical=reviewPanel.getByRole("article",{name:"Captura histórica · Edición histórica ficticia",exact:true});
 const registered=reviewPanel.getByRole("article",{name:"Registro bibliográfico · Ontología ficticia",exact:true});
 const privateRow=reviewPanel.getByRole("article",{name:"Ficha privada · Ontología ficticia",exact:true});
 const incomplete=reviewPanel.getByRole("article",{name:"Registro bibliográfico · Fenomenología ficticia",exact:true});
 for(const item of [historical,registered,privateRow])await item.getByLabel("Decisión",{exact:true}).selectOption("include");
 await incomplete.getByLabel("Decisión",{exact:true}).selectOption("exclude");
 const confirm=reviewPanel.getByRole("button",{name:"Confirmar bibliografía",exact:true});
 assert.equal(await confirm.isDisabled(),true);
 await historical.getByLabel("He revisado las advertencias",{exact:true}).check();
 assert.equal(await confirm.isDisabled(),false);
 const panelNode=await reviewPanel.elementHandle();
 for(const mode of ["side","modal","full","inline"]){
  await page.getByLabel("Abrir en",{exact:true}).selectOption(mode);
  assert.equal(await reviewPanel.evaluate((n,p)=>n===p,panelNode),true);
  assert.equal(await historical.getByLabel("Decisión",{exact:true}).inputValue(),"include");
  assert.equal(await historical.getByLabel("He revisado las advertencias",{exact:true}).isChecked(),true);await overflow();
 }
 await confirm.click();
 const apa=reviewPanel.getByLabel("Bibliografía APA generada",{exact:true});
 await apa.waitFor();const content=await apa.inputValue();
 assert.match(content,/1900/);assert.match(content,/1980/);assert.match(content,/2020/);
 assert.doesNotMatch(content,/Fragmento histórico QA reservado/);
 for(const [label,name] of [["Descargar APA","bibliografia-apa.txt"],["Descargar revisión JSON","revision-bibliografica.json"],["Descargar APA con formato","bibliografia-apa.html"],["Descargar BibTeX","bibliografia.bib"],["Descargar RIS","bibliografia.ris"],["Descargar CSL-JSON","bibliografia-csl.json"]]){
  const [download]=await Promise.all([page.waitForEvent("download"),reviewPanel.getByRole("button",{name:label,exact:true}).click()]);
  assert.equal(download.suggestedFilename(),name);
  const text=await readFile(await download.path(),"utf8");
  if(name.endsWith(".txt"))assert.equal(text,content);
  else if(name==="revision-bibliografica.json"){const data=JSON.parse(text);assert.equal(data.included.length,3);assert.equal(data.excluded.length,1);}
  else if(name.endsWith(".html"))assert.equal((text.match(/<p>/g)||[]).length,3);
  else if(name.endsWith(".bib"))assert.equal((text.match(/^@book\{/gm)||[]).length,3);
  else if(name.endsWith(".ris"))assert.equal((text.match(/^TY  - BOOK/gm)||[]).length,3);
  else if(name==="bibliografia-csl.json")assert.equal(JSON.parse(text).length,3);
  assert.doesNotMatch(text,/Fragmento histórico QA reservado/);
 }
 await page.getByRole("button",{name:"Cerrar consulta",exact:true}).click();
 assert.equal(await panelNode.evaluate(n=>n.textContent),"");await panelNode.dispose();
 assert.equal(await reviewPanel.count(),0);
 for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"])for(const width of [320,768,1440]){
  await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
  await page.setViewportSize({width,height:900});await overflow();
 }
 assert.equal(await editor.innerText(),draft);assert.equal(await editor.evaluate((n,p)=>n===p,editorNode),true);await editorNode.dispose();
}
