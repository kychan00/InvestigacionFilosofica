import {initializeApp,applicationDefault} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore,FieldValue,Timestamp} from "firebase-admin/firestore";
import {createWorkspaceAdminService} from "./workspace-admin-service.mjs";
import {createWorkspaceHttpHandler} from "./workspace-http-handler.mjs";

export function createConfiguredWorkspaceHandler({projectId,releaseId,rulesDigest,origin,enabled=false}={}){
 if(enabled!==true||typeof projectId!=="string"||!/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(projectId)||projectId.startsWith("demo-"))throw Error("Explicit release project required");
 if(process.env.FIRESTORE_EMULATOR_HOST||process.env.FIREBASE_AUTH_EMULATOR_HOST)throw Error("Use the dedicated emulator adapters in QA");
 const app=initializeApp({projectId,credential:applicationDefault()},"research-workspace-service");
 const db=getFirestore(app),auth=getAuth(app);
 const service=createWorkspaceAdminService({enabled:true,projectId,releaseId,rulesDigest,db,FieldValue,Timestamp,verifyIdToken:(token,checkRevoked)=>auth.verifyIdToken(token,checkRevoked)});
 return createWorkspaceHttpHandler({service,origin});
}
