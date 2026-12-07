// Node wrapper: environment is explicit, same SDK/lease as browser.
import {randomUUID} from "node:crypto";
import {openNotebookAuthClient} from "./workspace-notebook-auth-client.mjs";
export function openNotebookAuthHarness(projectId,{now=Date.now}={}){
 return openNotebookAuthClient(projectId,{authAddress:process.env.FIREBASE_AUTH_EMULATOR_HOST,firestoreAddress:process.env.FIRESTORE_EMULATOR_HOST,now,allocateId:randomUUID});
}
