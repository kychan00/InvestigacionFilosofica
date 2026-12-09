import {createWorkspaceShell} from "../../../js/workspace/features/shell.js";
import {fixture} from "../workspace-ui-lab/shell-fixture.mjs";
import {createTiptapEditorUI} from "./editor-ui.mjs";
// Rich factory is injected only from this bundled synthetic entry.
const shell=createWorkspaceShell({enabled:true,fixture,richEditorFactory:createTiptapEditorUI});
document.getElementById("shell-mount").append(shell.element);shell.mount();
window.addEventListener("pagehide",()=>shell.destroy(),{once:true});
