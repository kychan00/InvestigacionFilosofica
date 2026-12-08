import {collection,doc,getDocFromServer,getDocsFromServer,limit,query} from "https://www.gstatic.com/firebasejs/13.3.0/firebase-firestore.js";
import {auth,db,firebaseReady} from "../../firebase-client.js";
import {createProfileResearchComposition} from "./profile-research-composition.js";
import {assertProfileReadPath} from "./profile-research-reader.js";

export function createFirebaseProfileWorkspace({ownerUid,signal,openLegacy}){
 const user=auth?.currentUser;
 const isCurrent=()=>firebaseReady()&&auth.currentUser===user&&user?.uid===ownerUid&&user.emailVerified===true&&!signal.aborted;
 if(!isCurrent())throw Error("Private consultation unavailable");
 return createProfileResearchComposition({ownerUid,signal,isCurrent,openLegacy,
  async readCollection(path,count){
   if(!isCurrent())throw Error("Private consultation unavailable");
   assertProfileReadPath(ownerUid,path,"collection",count);
   const result=await getDocsFromServer(query(collection(db,...path),limit(count)));
   if(!isCurrent()||result.metadata.fromCache||result.metadata.hasPendingWrites)throw Error("Private consultation unavailable");
   return result.docs.map(item=>({...item.data(),id:item.id}));
  },
  async readDocument(path){
   if(!isCurrent())throw Error("Private consultation unavailable");
   assertProfileReadPath(ownerUid,path,"document");
   const result=await getDocFromServer(doc(db,...path));
   if(!isCurrent()||result.metadata.fromCache||result.metadata.hasPendingWrites)throw Error("Private consultation unavailable");
   return result.exists()?{...result.data(),id:result.id}:null;
  }
 });
}
