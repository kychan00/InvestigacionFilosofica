// Presentation admission only. This flag is not a security boundary and
// must never replace authentication, server authorization or Firestore rules.
export const WORKSPACE_PROFILE_ENABLED = false;
// Exact HTTPS endpoint, configured only with an approved service deployment.
export const WORKSPACE_SERVICE_ENDPOINT = null;
export const WORKSPACE_PROFILE_ROUTE = "mesa-de-trabajo";
export function canExposeWorkspaceProfile({enabled=false,user=null,composition=null}={}) {
  return enabled===true && typeof user?.uid==="string" && user.uid.length>0 &&
    user.emailVerified===true && composition?.mounted===true &&
    composition.ownerUid===user.uid;
}
export function resolveWorkspaceProfilePanel(requested,panelIds,available=false) {
  if(requested===WORKSPACE_PROFILE_ROUTE && available!==true)return "resumen";
  return Array.isArray(panelIds)&&panelIds.includes(requested)?requested:"resumen";
}
