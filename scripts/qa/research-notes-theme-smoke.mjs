import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";

const BASE =
  process.env.MOBILE_UI_BASE_URL ||
  "http://127.0.0.1:4173/";

const FIREBASE_PREFIX =
  "https://www.gstatic.com/firebasejs/13.3.0/";

const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"]
});

await mkdir("artifacts/research-notes-theme", { recursive: true });

const page = await browser.newPage({
  viewport: { width: 1280, height: 800 }
});

const pageErrors = [];
page.on("pageerror", error => {
  pageErrors.push(String(error?.stack || error?.message || error));
});

const appStub = `
export function initializeApp(config) {
  return { config };
}
`;

const authStub = `
export const browserLocalPersistence = { kind: "local" };

const user = {
  uid: "profile-smoke-user",
  displayName: "Sesión de prueba",
  email: "perfil@example.test",
  photoURL: "",
  providerData: [{ providerId: "google.com" }],
  emailVerified: true,
  getIdTokenResult() {
    globalThis.__profileTokenReadCalls =
      (globalThis.__profileTokenReadCalls || 0) + 1;
    return Promise.reject(new Error("Disabled Workspace must not request a token"));
  },
  reload() {
    globalThis.__profileReloadCalls =
      (globalThis.__profileReloadCalls || 0) + 1;
    return new Promise(() => {});
  }
};

export function getAuth() {
  const auth = {
    currentUser: user,
    languageCode: "es",
    authStateReady: async () => {}
  };
  globalThis.__profileMockAuth = auth;
  return auth;
}

export async function setPersistence() {
  return true;
}

export function onAuthStateChanged(auth, callback) {
  queueMicrotask(() => callback(auth.currentUser));
  return () => {};
}

export function onIdTokenChanged(auth, callback) {
  globalThis.__profileTokenObserverCalls =
    (globalThis.__profileTokenObserverCalls || 0) + 1;
  let active = true;
  queueMicrotask(() => {
    if (active) callback(auth.currentUser);
  });
  return () => { active = false; };
}

export async function signOut(auth) {
  auth.currentUser = null;
}

export async function updateProfile(target, changes) {
  Object.assign(target, changes || {});
}
`;

const firestoreStub = `
export function getFirestore() {
  return { kind: "firestore-mock" };
}

export function doc(...parts) {
  return { kind: "doc", parts };
}

export function collection(...parts) {
  return { kind: "collection", parts };
}

export function query(ref, ...constraints) {
  return { kind: "query", ref, constraints };
}

export function orderBy(field, direction) {
  return { field, direction };
}

export function serverTimestamp() {
  return { mockTimestamp: true };
}

export function getDoc() {
  globalThis.__profileFirestoreReadCalls =
    (globalThis.__profileFirestoreReadCalls || 0) + 1;
  return new Promise(() => {});
}

export async function getDocs() {
  return { docs: [] };
}

export function onSnapshot(ref, callback) {
  const path=(ref.ref||ref).parts||[];
  const kind=path.at(-1);
  const row=(id,data)=>({id,data:()=>data});
  let docs=[];
  if(kind==="projects")docs=[row("theme-project",{title:"Proyecto de prueba",status:"active",keywords:[]})];
  if(kind==="works"||kind==="library")docs=[row("work-theme",{title:"Artículo de prueba con título extenso",authors:[{name:"Ana García"}],type:"journal-article",year:2026,journal:"Revista de prueba",tags:[]})];
  if(kind==="workBibliographies")docs=[row("work-theme",{edition:{year:2025,label:"Edición privada de prueba"},bibliography:{kind:"article",authors:"García, A.",title:"Título bibliográfico privado",journal:"Revista de prueba",volume:"7",issue:"2",pages:"10–60"}})];
  if(kind==="notes")docs=[row("note-theme",{schemaVersion:1,type:"quote",title:"Cita de prueba",body:"Texto de prueba.\\nSegunda línea.",locator:{type:"page",value:"45"},source:{workId:"work-theme",title:"Artículo de prueba con título extenso",authors:[{name:"Ana García"}],year:2026,type:"journal-article",journal:"Revista de prueba"},bibliography:{authors:"García, A."},tags:["estética"],includeInAtlas:true})];
  // The browser fixture deliberately simulates a durable server across reloads.
  // Production never stores note positions in sessionStorage.
  if(kind==="noteBoards"){
    const saved=JSON.parse(sessionStorage.getItem("qa-notebook-board")||"{}");
    docs=Object.entries(saved).map(([id,data])=>row(id,data));
  }
  queueMicrotask(() => callback({ docs }));
  return () => {};
}

export async function setDoc() {}
export async function updateDoc() {}
export async function deleteDoc() {}
export async function runTransaction(db,callback){
  const writes=[];
  await callback({
    async get(ref){return {exists:()=>true,data:()=>({}),ref,id:ref.parts.at(-1)};},
    set(ref,data){writes.push({ref,data});}
  });
  if(globalThis.__qaRejectBoardWrite)throw new Error("simulated offline");
  const saved=JSON.parse(sessionStorage.getItem("qa-notebook-board")||"{}");
  for(const {ref,data} of writes){
    if(ref.parts.at(-2)!=="noteBoards")throw new Error("unexpected transaction");
    saved[ref.parts.at(-1)]={x:data.x,y:data.y};
  }
  sessionStorage.setItem("qa-notebook-board",JSON.stringify(saved));
}
`;

await page.route("**/*", async route => {
  const url = route.request().url();

  if (url === FIREBASE_PREFIX + "firebase-app.js") {
    await route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: appStub
    });
    return;
  }

  if (url === FIREBASE_PREFIX + "firebase-auth.js") {
    await route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: authStub
    });
    return;
  }

  if (url === FIREBASE_PREFIX + "firebase-firestore.js") {
    await route.fulfill({
      status: 200,
      contentType: "text/javascript",
      body: firestoreStub
    });
    return;
  }

  if (url.startsWith(BASE)) {
    await route.continue();
    return;
  }

  await route.abort();
});

try {
  await page.goto(new URL("perfil.html", BASE).href, {
    waitUntil: "domcontentloaded"
  });

  await page.waitForFunction(() => {
    const body = document.body;
    const workspace = document.querySelector("#profile-workspace");
    const loading = document.querySelector("#profile-loading");

    return (
      !body.classList.contains("profile-auth-pending") &&
      workspace &&
      workspace.hidden === false &&
      loading &&
      loading.hidden === true
    );
  }, null, { timeout: 3000 }).catch(error => {
    throw new Error("Profile bootstrap failed; browser errors: " + JSON.stringify(pageErrors), { cause: error });
  });

  await page.locator('[data-profile-nav="proyectos"]').click();
  await page.locator('[data-project-open="theme-project"]').click();
  await page.locator('[data-project-work-notes="work-theme"]').waitFor();
  const snapshots=[];
  for(const [width,height] of [[320,900],[390,900],[768,1024],[834,1194],[1024,768],[1194,834],[1440,900]]){
    await page.setViewportSize({width,height});
    const tablet=width>=701&&width<=1366,portrait=tablet&&height>=width;
    for(const shell of ["default","territory","marginalia","observatory"]){
      for(const mode of ["light","dark"]){
        await page.evaluate(({shell,mode})=>{document.body.dataset.profileShell=shell;document.documentElement.dataset.theme=mode;},{shell,mode});
        await page.locator('[data-project-view="works"]').click();
        await page.locator('[data-project-work-notes="work-theme"]').click();
        await page.locator('#research-notes-dialog blockquote.notes-body').waitFor();
        if(width===320&&shell==="default"&&mode==="light"){
          assert.equal(await page.locator('#research-notes-dialog [name="editionYear"]').inputValue(),"2025");
          assert.equal(await page.locator('#research-notes-dialog [name="apaVolume"]').inputValue(),"7");
          assert.equal(await page.locator('#research-notes-dialog [name="apaTitle"]').inputValue(),"Título bibliográfico privado");
          assert.ok(await page.locator('[data-notes-save-bibliography]').isEnabled());
          await page.locator('#research-notes-dialog .notes-card-actions button').first().click();
          assert.equal(await page.locator('#research-notes-dialog [name="editionYear"]').inputValue(),"");
          assert.equal(await page.locator('#research-notes-dialog [name="apaTitle"]').inputValue(),"");
          assert.ok(await page.locator('[data-notes-save-bibliography]').isDisabled());
          await page.locator('[data-notes-reset]').click();
          assert.equal(await page.locator('#research-notes-dialog [name="editionYear"]').inputValue(),"2025");
        }
        const measured=await page.locator("#research-notes-dialog").evaluate(d=>{
          const r=d.getBoundingClientRect(),style=getComputedStyle(d);
          const bg=style.backgroundColor,fg=style.color;
          return {left:r.left,right:r.right,width:r.width,scroll:d.scrollWidth,client:d.clientWidth,bg,fg};
        });
        assert.ok(measured.left>=-1&&measured.right<=width+1,JSON.stringify({width,shell,mode,measured}));
        assert.ok(measured.scroll<=measured.client+2,JSON.stringify({width,shell,mode,measured}));
        assert.notEqual(measured.bg,measured.fg);
        const ornament=await page.locator("#research-notes-dialog .notes-header").evaluate(h=>{
          const band=h.querySelector(".notes-ornamental-band"),close=h.querySelector("[data-notes-close]"),svg=h.querySelector(".notes-frontispiece");
          return {band:band.getBoundingClientRect().width,cornerCount:h.querySelectorAll(".notes-corner").length,pointer:getComputedStyle(band).pointerEvents,close:close.getBoundingClientRect().width,medallion:getComputedStyle(svg).display};
        });
        assert.ok(ornament.band>0&&ornament.cornerCount===2&&ornament.pointer==="none"&&ornament.close>=44,JSON.stringify({width,shell,mode,ornament}));
        if(width>=390)assert.notEqual(ornament.medallion,"none");
        if(width===320||width===390||tablet){
          const details=page.locator("#research-notes-dialog form > details.notes-edition");
          for(const d of await details.all())await d.locator("summary").click();
          const expanded=await page.locator("#research-notes-dialog").evaluate(d=>({scroll:d.scrollWidth,client:d.clientWidth}));
          assert.ok(expanded.scroll<=expanded.client+2,JSON.stringify({width,shell,mode,expanded}));
          for(const d of await details.all())await d.locator("summary").click();
        }
        if(tablet){
          const geometry=await page.locator("#research-notes-dialog").evaluate(d=>{
            const editor=d.querySelector(".notes-editor").getBoundingClientRect(),archive=d.querySelector(".notes-archive").getBoundingClientRect(),body=d.querySelector('[name="body"]'),jump=d.querySelector(".notes-tablet-index");
            return {editor:editor.toJSON(),archive:archive.toJSON(),font:parseFloat(getComputedStyle(body).fontSize),minHeight:parseFloat(getComputedStyle(body).minHeight),bodyHeight:body.getBoundingClientRect().height,jump:getComputedStyle(jump).display};
          });
          assert.ok(geometry.font>=17&&geometry.minHeight>=(portrait?260:200)&&geometry.bodyHeight>=(portrait?260:200),JSON.stringify({width,height,shell,mode,geometry}));
          if(portrait){
            assert.ok(geometry.editor.top<geometry.archive.top&&Math.abs(geometry.editor.width-geometry.archive.width)<=2&&geometry.jump!=="none",JSON.stringify(geometry));
            await page.locator('[data-notes-jump="archive"]').click();
            assert.equal(await page.evaluate(()=>document.activeElement?.dataset.notesSection),"archive");
            await page.locator('[data-notes-jump="editor"]').click();
            assert.equal(await page.evaluate(()=>document.activeElement?.dataset.notesSection),"editor");
            await page.locator('[data-notes-jump="top"]').click();
          }else{
            assert.ok(geometry.editor.left>=geometry.archive.right-2&&geometry.editor.width>geometry.archive.width&&geometry.jump==="none",JSON.stringify(geometry));
          }
        }
        snapshots.push({shell,mode,bg:measured.bg,fg:measured.fg});
        if(width===390||width===1440||tablet){await page.locator("#research-notes-dialog").evaluate(d=>d.scrollTop=0);await page.screenshot({path:"artifacts/research-notes-theme/"+shell+"-"+mode+"-"+width+"-baroque-modal.png",animations:"disabled"});}
        await page.locator("[data-notes-close]").click();
        // Both modal shells use the same palette; verify every combination.
        await page.locator('[data-profile-nav="biblioteca"]').click();
        await page.locator('[data-library-bibliography="work-theme"]').click();
        const sheet=page.locator("#work-bibliography-dialog");
        await sheet.waitFor();
        assert.equal(await sheet.locator('[name="editionYear"]').inputValue(),"2025");
        const bm=await sheet.evaluate(d=>{const r=d.getBoundingClientRect(),s=getComputedStyle(d);return {left:r.left,right:r.right,scroll:d.scrollWidth,client:d.clientWidth,bg:s.backgroundColor,fg:s.color};});
        assert.ok(bm.left>=-1&&bm.right<=width+1&&bm.scroll<=bm.client+2,JSON.stringify({width,shell,mode,bm}));
        assert.equal(bm.bg,measured.bg);assert.equal(bm.fg,measured.fg);
        if(tablet){
          const sections=await sheet.locator(".notes-bibliography-fields").evaluate(el=>Array.from(el.querySelectorAll(":scope > details"),x=>x.getBoundingClientRect().toJSON()));
          assert.equal(sections.length,2);
          if(portrait)assert.ok(sections[1].top>=sections[0].bottom-2);
          else assert.ok(sections[1].left>=sections[0].right-2);
        }
        assert.equal(await sheet.locator(".notes-header .notes-corner").count(),2);
        assert.ok(await sheet.locator(".notes-header .notes-ornamental-band").isVisible());
        if(width===390||width===1440||tablet)await page.screenshot({path:"artifacts/research-notes-theme/"+shell+"-"+mode+"-"+width+"-bibliography.png",animations:"disabled"});
        await sheet.locator("[data-bibliography-close]").click();
        await page.locator('[data-profile-nav="proyectos"]').click();
        await page.locator('[data-project-open="theme-project"]').click();
        await page.locator('[data-project-view="notes"]').click();
        await page.locator("[data-notes-archive-list] .notes-card").waitFor();
        if(width===320&&shell==="default"&&mode==="light"){
          await page.locator("[data-notes-export] summary").click();
          const downloadButton=page.locator('[data-notes-export-format="md"]');
          const [download]=await Promise.all([page.waitForEvent("download"),downloadButton.click()]);
          assert.equal(download.suggestedFilename(),"cuaderno-Proyecto-de-prueba.md");
          assert.match(await readFile(await download.path(),"utf8"),/Texto de prueba/);
          for(const [format,extension] of [["xlsx",".xlsx"],["apa","-apa.txt"]]){
            const [file]=await Promise.all([page.waitForEvent("download"),page.locator('[data-notes-export-format="'+format+'"]').click()]);
            assert.equal(file.suggestedFilename(),"cuaderno-Proyecto-de-prueba"+extension);
            const bytes=await readFile(await file.path());
            if(format==="xlsx")assert.equal(bytes.readUInt32LE(0),0x04034b50);
            else assert.match(bytes.toString("utf8"),/García, 2026, p\. 45/);
          }
          await page.locator("[data-notes-export] select").selectOption("filtered");
          await page.locator("[data-notes-search]").fill("sin coincidencias xyz");
          assert.equal(await downloadButton.isDisabled(),true);
          await page.locator("[data-notes-search]").fill("");
          assert.equal(await downloadButton.isEnabled(),true);
          await page.locator("[data-notes-export] summary").click();
        }
        await page.locator('[data-notes-layout="board"]').click();
        await page.locator(".board-note").waitFor();
        const boardViewport=page.locator("[data-board-viewport]");
        const board=await boardViewport.boundingBox();
        assert.ok(board.x>=-1&&board.x+board.width<=width+1,JSON.stringify({width,shell,mode,board}));
        const before=await boardViewport.evaluate(el=>({
          client:el.clientWidth,scroll:el.scrollWidth,
          panel:el.closest("#project-view-notes").getBoundingClientRect().toJSON(),
          documentWidth:document.documentElement.scrollWidth
        }));
        assert.ok(before.panel.left>=-1&&before.panel.right<=width+1,JSON.stringify({width,shell,mode,before}));
        if(width===320)assert.ok(before.scroll>before.client,JSON.stringify({width,shell,mode,before}));
        await page.locator("[data-board-plus]").click();
        const after=await boardViewport.evaluate(el=>({
          client:el.clientWidth,scroll:el.scrollWidth,
          documentWidth:document.documentElement.scrollWidth
        }));
        assert.ok(Math.abs(after.client-before.client)<=1,JSON.stringify({width,shell,mode,before,after}));
        assert.ok(after.documentWidth<=before.documentWidth+1,JSON.stringify({width,shell,mode,before,after}));
        if(width===320)assert.ok(after.scroll>before.scroll,JSON.stringify({width,shell,mode,before,after}));
        await page.locator("[data-board-reset]").click();
        if(width===1440)await page.screenshot({path:"artifacts/research-notes-theme/"+shell+"-"+mode+"-board.png",animations:"disabled"});
        await page.locator('[data-notes-layout="archive"]').click();
        await page.locator('[data-project-view="atlas"]').click();
        await page.locator("[data-note-atlas-graph] svg").waitFor();
        const atlas=await page.locator("[data-note-atlas-graph]").boundingBox();
        assert.ok(atlas.x>=-1&&atlas.x+atlas.width<=width+1,JSON.stringify({width,shell,mode,atlas}));
      }
    }
  }
  assert.equal(new Set(snapshots.filter(x=>x.mode==="light").map(x=>x.bg)).size>=3,true);
  // Actual Chromium input events (storage is mocked; real transactions have
  // their separate Firestore Emulator workflow).
  await page.setViewportSize({width:1440,height:900});
  await page.locator('[data-project-view="notes"]').click();
  await page.locator('[data-notes-layout="board"]').click();
  const viewport=page.locator("[data-board-viewport]");
  const card=page.locator('[data-board-note="note-theme"]');
  const handle=card.locator("[data-board-move]");
  const status=page.locator("[data-board-status]");
  const zoom=page.locator("[data-board-zoom]");
  await card.waitFor();
  await page.locator("[data-board-reset]").click();
  await handle.scrollIntoViewIfNeeded();
  const position=()=>card.evaluate(el=>({x:parseInt(el.style.left),y:parseInt(el.style.top)}));
  const saved=()=>page.evaluate(()=>JSON.parse(sessionStorage.getItem("qa-notebook-board")||"{}")["note-theme"]);
  const first=await position();
  const grip=await handle.boundingBox();
  await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);
  await page.mouse.down();
  await page.mouse.move(grip.x+grip.width/2+60,grip.y+grip.height/2+35,{steps:6});
  await page.mouse.up();
  await page.waitForFunction(()=>document.querySelector("[data-board-status]").textContent==="Posición guardada.");
  assert.deepEqual(await position(),{x:first.x+60,y:first.y+35});
  assert.deepEqual(await saved(),await position());
  await handle.focus();
  await page.keyboard.press("ArrowRight");
  await page.waitForFunction(()=>document.querySelector("[data-board-status]").textContent==="Posición guardada.");
  assert.equal(await handle.evaluate(el=>document.activeElement===el),true);
  assert.deepEqual(await position(),{x:first.x+72,y:first.y+35});
  const confirmed=await position();
  await page.evaluate(()=>globalThis.__qaRejectBoardWrite=true);
  await page.keyboard.press("Shift+ArrowDown");
  await page.waitForFunction(()=>document.querySelector("[data-board-status]").textContent.includes("se restauró"));
  assert.deepEqual(await position(),confirmed);
  assert.deepEqual(await saved(),confirmed);
  assert.equal(await handle.evaluate(el=>document.activeElement===el),true);
  await page.evaluate(()=>globalThis.__qaRejectBoardWrite=false);

  await page.setViewportSize({width:390,height:900});
  await page.locator("[data-board-reset]").click();
  await viewport.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
  const bounds=await viewport.boundingBox();
  const x=bounds.x+Math.min(50,bounds.width/4),y=bounds.y+bounds.height-70;
  const cdp=await page.context().newCDPSession(page);
  await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
  const touch=(type,touchPoints)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints});
  await touch("touchStart",[{x:x+90,y,id:1}]);
  await touch("touchMove",[{x:x+15,y,id:1}]);
  await touch("touchEnd",[]);
  assert.ok(await viewport.evaluate(el=>el.scrollLeft)>0,"touch pan must move the viewport");
  await page.locator("[data-board-reset]").click();
  await viewport.evaluate(el=>el.scrollIntoView({block:"center",behavior:"instant"}));
  const b=await viewport.boundingBox(),cx=b.x+b.width/2,cy=b.y+b.height-70;
  await touch("touchStart",[{x:cx-25,y:cy,id:1},{x:cx+25,y:cy,id:2}]);
  await touch("touchMove",[{x:cx-60,y:cy,id:1},{x:cx+60,y:cy,id:2}]);
  await touch("touchEnd",[]);
  assert.ok(parseInt(await zoom.textContent())>100,"pinch must increase zoom");
  await cdp.send("Emulation.setTouchEmulationEnabled",{enabled:false});
  await cdp.detach();
  await page.locator("[data-board-reset]").click();
  await page.reload({waitUntil:"domcontentloaded"});
  await page.locator('[data-project-work-notes="work-theme"]').waitFor();
  await page.locator('[data-project-view="notes"]').click();
  await page.locator('[data-notes-layout="board"]').click();
  await card.waitFor();
  assert.deepEqual(await position(),confirmed,"reloaded board restores last saved coordinates");
  await page.locator('[data-notes-layout="archive"]').click();
  await page.locator('[data-notes-archive-list] .notes-card').waitFor();
  assert.equal(await page.evaluate(()=>globalThis.__profileTokenObserverCalls||0),0);
  assert.equal(await page.evaluate(()=>globalThis.__profileTokenReadCalls||0),0);
  assert.deepEqual(pageErrors,[]);
  process.stdout.write("Research notebook gestures, keyboard focus, rollback, downloads and reload OK\\n");
  process.stdout.write("Research notebook theme matrix: 4 shells x 2 modes x 4 widths OK\n");
} finally {
  await browser.close();
}
