// Deferred browser regression, invoked by the existing loopback-only Auth/Firestore
// harness after its original notebook scenario. Admin writes are fixture setup
// and external changes only; the browser has no reading write capability.
import assert from "node:assert/strict";
import {doc,setDoc,deleteDoc,Timestamp} from "firebase/firestore";
import {assertFixtureAbsent,assertRetiredNode} from "../workspace-editor-spike/browser-privacy-assertions.mjs";

const stored=(page,revision=1,epoch="fixture-epoch-000001")=>({
 schemaVersion:1,assignmentEpoch:epoch,revision,
 state:{role:"primary",status:"reading",currentPage:page,totalPages:100},
 updatedAt:Timestamp.fromMillis(1000+revision)
});
const blank=()=>({...stored(1),state:{role:null,status:null,currentPage:null,totalPages:null}});
const work=title=>({title,type:"book",year:1900,authors:[{name:"Autor QA"}],publisher:"Editorial registrada QA"});
const sheet=title=>({edition:{year:2020,publisher:"Editorial privada QA"},bibliography:{kind:"book",authors:"QA, A.",title}});
const extraIds=["reading-legacy","reading-bad","reading-blank"];
const sheetIds=["w","reading-legacy","reading-unassigned"];
export async function runAuthorizedReadingsBrowserScenario({context,origin,seed,auth,users,password,project,otherProject,errors}){
 const base=(user,p=project)=>["users",user.account.uid,"projects",p];
 const bib=(user,id)=>["users",user.account.uid,"workBibliographies",id];
 const adminChange=fn=>seed.env.withSecurityRulesDisabled(ctx=>fn(ctx.firestore()));
 const a=users[0],b=users[1],u=users[2];
 const titleA="Obra privada ficticia A",titleB="Obra privada ficticia B";
 const privateA="Edición privada exclusiva QA A",privateB="Edición privada exclusiva QA B";
 const detachedTitle="Lectura retirada QA A",detachedSheet="Ficha de lectura retirada QA A";
 const unassigned="Ficha nunca asignada QA A";
 const draftMarker="Borrador de lecturas QA A.";
 const page=await context.newPage();
 page.on("pageerror",e=>errors.push(e.message));
 const btn=name=>page.getByRole("button",{name,exact:true});
 const view=page.locator(".if-ws-reading-view");
 const row=id=>view.locator('[data-reading-id="'+id+'"]');
 const editor=page.locator(".if-ws-rich-document .tiptap");
 const article=page.getByRole("article",{name:"Contenido de consulta",exact:true});
 const status=page.locator("#consult");
 const search=()=>view.getByLabel("Buscar lectura",{exact:true});
 const ready=async()=>{await status.getByText("Lectura de emulador confirmada. Solo consulta.",{exact:true}).waitFor({timeout:30000});await view.waitFor();};
 async function login(user){
  await page.getByLabel("Correo ficticio de QA").fill(user.account.email);
  await page.getByLabel("Contraseña ficticia de QA").fill(password);
  await btn("Iniciar sesión de emulador").click();
 }
 async function consult(id,marker){
  await row(id).getByRole("button",{name:"Consultar bibliografía",exact:true}).click();
  await article.getByText(marker,{exact:true}).waitFor();
  return article.elementHandle();
 }
 async function assertReadOnly(){
  assert.equal(await view.getByRole("button",{name:"Editar seguimiento",exact:true}).count(),0);
  assert.equal(await view.locator('[aria-label="Editar seguimiento de lectura"]').count(),0);
  assert.equal(await page.getByRole("button",{name:"Preparar bibliografía",exact:true}).count(),0);
 }
 async function retire(handle){await assertRetiredNode(handle,{detached:true});await handle.dispose();}
 try{
  await adminChange(async db=>{
   for(const user of users){
    for(const p of [project,otherProject])await setDoc(doc(db,...base(user,p)),{workspaceVersion:1,workspaceActivationId:p===project?"activation-readings-a":"activation-readings-b"},{merge:true});
    await setDoc(doc(db,...base(user),"works","w"),{wsReading:stored(user===a?30:70)},{merge:true});
    await setDoc(doc(db,...base(user,otherProject),"works","w"),{wsReading:stored(5)},{merge:true});
    await setDoc(doc(db,...bib(user,"w")),sheet(user===a?privateA:privateB));
   }
   await setDoc(doc(db,...base(a),"works",extraIds[0]),work(detachedTitle));
   await setDoc(doc(db,...base(a),"works",extraIds[1]),{...work("Lectura incompatible QA A"),wsReading:{...stored(10),schemaVersion:999}});
   await setDoc(doc(db,...base(a),"works",extraIds[2]),{...work("Lectura inicializada vacía QA A"),wsReading:blank()});
   await setDoc(doc(db,...bib(a,extraIds[0])),sheet(detachedSheet));
   await setDoc(doc(db,...bib(a,"reading-unassigned")),sheet(unassigned));
  });
  const response=await page.goto(origin+"/notebook-authorized-sdk?readings=1");
  assert.equal(response.status(),200);
  await status.getByText("Ingrese una cuenta ficticia del emulador.",{exact:true}).waitFor({timeout:20000});
  await login(u);
  await status.getByText("Sesión verificada no disponible.",{exact:true}).waitFor({timeout:20000});
  assert.equal(await view.count(),0);
  await login(a);await ready();await assertReadOnly();
  assert.equal(await view.locator("[data-reading-id]").count(),4);
  await row("w").getByText("Página 30 de 100 · 30 %",{exact:true}).waitFor();
  await row(extraIds[0]).getByText("Seguimiento sin inicializar",{exact:true}).waitFor();
  await row(extraIds[1]).getByText("Registro de seguimiento incompatible",{exact:true}).waitFor();
  for(const id of extraIds.slice(0,2))await row(id).getByText("Progreso desconocido",{exact:true}).waitFor();
  await view.getByLabel("Filtrar clasificación",{exact:true}).selectOption("unset");
  assert.equal(await view.locator("[data-reading-id]").count(),1);
  assert.equal(await row(extraIds[2]).count(),1);
  await view.getByLabel("Filtrar clasificación",{exact:true}).selectOption("all");
  await assertFixtureAbsent(page,[titleB,privateB,unassigned]);
  const original=await editor.elementHandle();
  await editor.locator("p").first().click();await page.keyboard.press("End");await page.keyboard.insertText(" "+draftMarker);
  // innerText depends on layout/focus (WebKit adds a final line separator
  // before the presentation transition). Compare DOM content and markup
  // instead; ignore only ProseMirror's synthetic caret sentinels, not actual
  // hard breaks, paragraph boundaries, text whitespace or formatting.
  const snapshotDraft=()=>editor.evaluate(node=>{
   const copy=node.cloneNode(true);
   for(const sentinel of copy.querySelectorAll("br.ProseMirror-trailingBreak,img.ProseMirror-separator"))sentinel.remove();
   return {text:copy.textContent,markup:copy.innerHTML};
  });
  const draft=await snapshotDraft();
  assert.ok(draft.text.includes(draftMarker),"Expected edited draft before consultation");
  async function sameEditor(){assert.equal(await editor.evaluate((n,p)=>n===p,original),true);assert.deepEqual(await snapshotDraft(),draft);}
  await btn("Buscar referencias autorizadas").click();
  await page.getByLabel("Buscar en mi investigación",{exact:true}).fill("Consulta privada QA");
  let opened=await consult("w",privateA);
  assert.equal(await page.locator(".if-ws-unified-picker").evaluate(n=>n.hidden),true);
  await assertFixtureAbsent(page,["Consulta privada QA"]);
  assert.equal(await opened.evaluate(n=>n===document.activeElement),true);
  const mode=page.getByLabel("Abrir en",{exact:true});
  for(const presentation of ["inline","side","modal","full","inline"]){
   await mode.selectOption(presentation);
   assert.equal(await article.evaluate((n,p)=>n===p,opened),true);
   await sameEditor();
  }
  await btn("Cerrar consulta").click();await retire(opened);
  assert.equal(await row("w").getByRole("button",{name:"Consultar bibliografía",exact:true}).evaluate(n=>n===document.activeElement),true);
  // Exercise all supported themes, light modes and viewports without clipping.
  for(const theme of ["default","territory","marginalia","observatory"])for(const light of ["light","dark"])for(const width of [320,768,1440]){
   await page.getByLabel("Apariencia",{exact:true}).selectOption(theme);await page.getByLabel("Luminosidad",{exact:true}).selectOption(light);
   await page.setViewportSize({width,height:900});
   const overflow=await page.evaluate(async()=>{await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));return document.documentElement.scrollWidth>document.documentElement.clientWidth;});
   assert.equal(overflow,false,"Authorized readings overflow: "+theme+"/"+light+"/"+width);
  }
  await page.setViewportSize({width:1440,height:900});
  // A confirmed refresh retires the previous view, search field and open
  // bibliography; an assignment removed on another device must disappear.
  await search().fill("retirada");
  const oldField=await search().elementHandle(),oldView=await view.elementHandle(),oldRow=await row(extraIds[0]).elementHandle();
  const oldHeading=await row(extraIds[0]).locator("h3").elementHandle();
  opened=await consult(extraIds[0],detachedSheet);
  const oldCell=await article.getByText(detachedSheet,{exact:true}).elementHandle();
  await adminChange(async db=>{
   await deleteDoc(doc(db,...base(a),"works",extraIds[0]));
   await setDoc(doc(db,...base(a),"works","w"),{wsReading:stored(45,2)},{merge:true});
  });
  await btn("Actualizar lectura autorizada").click();await ready();
  await retire(oldView);await retire(oldRow);await retire(opened);await retire(oldHeading);await retire(oldCell);
  assert.equal(await oldField.evaluate(node=>node.value),"");await oldField.dispose();
  assert.equal(await search().inputValue(),"");
  assert.equal(await view.locator("[data-reading-id]").count(),3);
  await row("w").getByText("Página 45 de 100 · 45 %",{exact:true}).waitFor();
  await assertFixtureAbsent(page,[detachedTitle,detachedSheet,unassigned]);await sameEditor();
  // Reconnection alone does not publish private records.
  opened=await consult("w",privateA);
  const offlineView=await view.elementHandle();
  await context.setOffline(true);
  await status.getByText("Sin conexión. Consultas retiradas; borrador local disponible.",{exact:true}).waitFor({timeout:20000});
  await retire(offlineView);await retire(opened);
  assert.equal(await view.count(),0);await assertFixtureAbsent(page,[titleA,privateA]);await sameEditor();
  await context.setOffline(false);
  await status.getByText("Conexión disponible. Actualice la lectura para volver a consultar.",{exact:true}).waitFor({timeout:20000});
  assert.equal(await view.count(),0);
  await btn("Actualizar lectura autorizada").click();await ready();await sameEditor();
  // Same owner, same work ID, distinct assignment progress; private
  // bibliography deliberately remains account-wide.
  opened=await consult("w",privateA);
  const previousScope=await view.elementHandle();
  await btn("Cambiar proyecto de prueba").click();await ready();
  await page.getByRole("heading",{name:"Proyecto de prueba B",exact:true}).waitFor();
  await retire(previousScope);await retire(opened);await retire(original);
  await row("w").getByText("Página 5 de 100 · 5 %",{exact:true}).waitFor();
  assert.equal(await view.locator("[data-reading-id]").count(),1);
  await assertFixtureAbsent(page,[titleA,draftMarker,privateA]);
  opened=await consult("w",privateA);await btn("Cerrar consulta").click();await retire(opened);
  await btn("Cambiar proyecto de prueba").click();await ready();
  await page.getByRole("heading",{name:"Proyecto de prueba A",exact:true}).waitFor();
  assert.deepEqual(await snapshotDraft(),draft);
  // Another owner must not inherit the previous query, article or draft.
  opened=await consult("w",privateA);const ownerView=await view.elementHandle();
  await btn("Cerrar sesión de prueba").click();
  await status.getByText("Sesión cerrada. El borrador permanece aislado en memoria.",{exact:true}).waitFor();
  await retire(ownerView);await retire(opened);
  await assertFixtureAbsent(page,[titleA,privateA,draftMarker]);
  await login(b);await ready();await assertReadOnly();
  await row("w").getByText("Página 70 de 100 · 70 %",{exact:true}).waitFor();
  opened=await consult("w",privateB);await assertFixtureAbsent(page,[titleA,privateA,draftMarker]);
  const revokedView=await view.elementHandle();
  await auth.updateUser(b.account.uid,{emailVerified:false});
  await btn("Renovar token de prueba").evaluate(node=>node.click());
  await status.getByText("Autorización terminada. Borrador aislado; vuelva a autenticar su cuenta.",{exact:true}).waitFor({timeout:30000});
  await retire(revokedView);await retire(opened);
  assert.equal(await view.count(),0);await assertFixtureAbsent(page,[titleB,privateB]);
  await auth.updateUser(b.account.uid,{emailVerified:true});
  await login(a);await ready();assert.deepEqual(await snapshotDraft(),draft);
  // Removing the activated root must deny the next explicit read.
  opened=await consult("w",privateA);const deletedView=await view.elementHandle();
  await adminChange(db=>deleteDoc(doc(db,...base(a))));
  await btn("Actualizar lectura autorizada").click();
  await status.getByText("Autorización terminada. Borrador aislado; vuelva a autenticar su cuenta.",{exact:true}).waitFor({timeout:30000});
  await retire(deletedView);await retire(opened);
  assert.equal(await view.count(),0);await assertFixtureAbsent(page,[titleA,privateA,draftMarker]);
 }finally{
  try{await context.setOffline(false);await page.close();}
  finally{
   try{await auth.updateUser(b.account.uid,{emailVerified:true});}
   finally{await adminChange(async db=>{
    for(const id of extraIds)await deleteDoc(doc(db,...base(a),"works",id));
    for(const user of users)for(const id of sheetIds)await deleteDoc(doc(db,...bib(user,id)));
   });}
  }
 }
}
