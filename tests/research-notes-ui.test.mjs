import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
test("private reading cards expose notebook dialog with literal quote markup and all six types",()=>{
 const html=read("perfil.html"),js=read("js/profile.js"),controller=read("js/research-notes.js");
 assert.match(html,/dialog id="research-notes-dialog"/);
 for(const type of ["reflection","idea","quote","contradiction","question","connection"])assert.ok(html.includes('value="'+type+'"'));
 assert.match(js,/data-project-work-notes/);
 assert.match(controller,/n.type==="quote"\?"blockquote":"p"/);
 assert.match(controller,/el.textContent = text/);
 assert.doesNotMatch(controller,/innerHTML|insertAdjacentHTML/);
});
test("notebook lifecycle clears private contents, guards stale callbacks and retains failed drafts",()=>{
 const controller=read("js/research-notes.js"),profile=read("js/profile.js");
 assert.match(profile,/function stopRealtimeListeners\(\) \{\s*researchNotebook.clear\(\)/);
 assert.match(profile,/researchNotebook.selectProject\(currentUser.uid,id/);
 assert.match(controller,/if\s*\(unsubscribe\)\s*unsubscribe\(\)/);
 assert.match(controller,/token!==revision/);
 assert.match(controller,/token === revision/);
 assert.match(controller,/Su borrador sigue aquí/);
 assert.match(controller,/list.replaceChildren\(\)/);
 assert.match(controller,/event.preventDefault\(\);close\(\)/);
 assert.match(controller,/await createResearchNote/);
 assert.match(controller,/await updateResearchNote/);
 assert.match(controller,/await deleteResearchNote/);
});
test("notebook CSS is scoped, responsive and preserves whitespace",()=>{
 const css=read("css/research-notes.css");
 assert.match(css,/max-height:calc\(100dvh/);
 assert.match(css,/white-space:pre-wrap/);
 assert.match(css,/@media\(max-width:700px\)/);
 assert.match(css,/var\(--profile-accent/);
});
