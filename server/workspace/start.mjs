import {createConfiguredWorkspaceHandler} from "./workspace-bootstrap.mjs";
import {createWorkspaceNodeServer} from "./workspace-node-http.mjs";

if(process.env.WORKSPACE_ENABLED!=="true")throw Error("Workspace service is disabled");
const port=Number(process.env.PORT||8080);
if(!Number.isSafeInteger(port)||port<1||port>65535)throw Error("Invalid port");
const handler=createConfiguredWorkspaceHandler({
 enabled:true,projectId:process.env.FIREBASE_PROJECT_ID,releaseId:process.env.WORKSPACE_RELEASE_ID,
 rulesDigest:process.env.WORKSPACE_RULES_DIGEST,origin:process.env.WORKSPACE_PROFILE_ORIGIN
});
createWorkspaceNodeServer(handler).listen(port,"0.0.0.0");
