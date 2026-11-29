import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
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
  if(kind==="works")docs=[row("work-theme",{title:"Artículo de prueba con título extenso",authors:[{name:"Ana García"}],type:"journal-article",year:2026,journal:"Revista de prueba",tags:[]})];
  if(kind==="notes")docs=[row("note-theme",{schemaVersion:1,type:"quote",title:"Cita de prueba",body:"Texto de prueba.\\nSegunda línea.",locator:{type:"page",value:"45"},source:{workId:"work-theme",title:"Artículo de prueba con título extenso",authors:[{name:"Ana García"}],year:2026,type:"journal-article",journal:"Revista de prueba"},bibliography:{authors:"García, A."},tags:["estética"],includeInAtlas:true})];
  queueMicrotask(() => callback({ docs }));
  return () => {};
}

export async function setDoc() {}
export async function updateDoc() {}
export async function deleteDoc() {}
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
  }, null, { timeout: 3000 });

  await page.locator('[data-profile-nav="proyectos"]').click();
  await page.locator('[data-project-open="theme-project"]').click();
  await page.locator('[data-project-work-notes="work-theme"]').waitFor();
  const snapshots=[];
  for(const width of [320,390,768,1440]){
    await page.setViewportSize({width,height:900});
    for(const shell of ["default","territory","marginalia","observatory"]){
      for(const mode of ["light","dark"]){
        await page.evaluate(({shell,mode})=>{document.body.dataset.profileShell=shell;document.documentElement.dataset.theme=mode;},{shell,mode});
        await page.locator('[data-project-view="works"]').click();
        await page.locator('[data-project-work-notes="work-theme"]').click();
        await page.locator('#research-notes-dialog blockquote.notes-body').waitFor();
        const measured=await page.locator("#research-notes-dialog").evaluate(d=>{
          const r=d.getBoundingClientRect(),style=getComputedStyle(d);
          const bg=style.backgroundColor,fg=style.color;
          return {left:r.left,right:r.right,width:r.width,scroll:d.scrollWidth,client:d.clientWidth,bg,fg};
        });
        assert.ok(measured.left>=-1&&measured.right<=width+1,JSON.stringify({width,shell,mode,measured}));
        assert.ok(measured.scroll<=measured.client+2,JSON.stringify({width,shell,mode,measured}));
        assert.notEqual(measured.bg,measured.fg);
        snapshots.push({shell,mode,bg:measured.bg,fg:measured.fg});
        if(width===390)await page.screenshot({path:"artifacts/research-notes-theme/"+shell+"-"+mode+"-modal.png",animations:"disabled"});
        await page.locator("[data-notes-close]").click();
        await page.locator('[data-project-view="notes"]').click();
        await page.locator("[data-notes-archive-list] .notes-card").waitFor();
        if(width===320&&shell==="default"&&mode==="light"){
          await page.locator("[data-notes-export] summary").click();
          const downloadButton=page.locator('[data-notes-export-format="md"]');
          const [download]=await Promise.all([page.waitForEvent("download"),downloadButton.click()]);
          assert.equal(download.suggestedFilename(),"cuaderno-Proyecto-de-prueba.md");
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
  assert.deepEqual(pageErrors,[]);
  process.stdout.write("Research notebook theme matrix: 4 shells x 2 modes x 4 widths OK\n");
} finally {
  await browser.close();
}
