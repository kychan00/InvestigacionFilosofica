import { createWorkspaceShell } from "/js/workspace/features/shell.js";
import {fixture} from "/shell-fixture.js";
const shell=createWorkspaceShell({enabled:true,fixture});
document.getElementById("shell-mount").appendChild(shell.element);
shell.mount();
window.addEventListener("pagehide",()=>shell.destroy(),{once:true});
