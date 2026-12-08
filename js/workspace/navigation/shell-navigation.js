// Phase 01: in-memory navigation only. No private URLs or persistence.
export const SHELL_ROUTES = Object.freeze(["home","recent","projects","library","notebook","pages","document"]);
export function createShellNavigation({ projectIds = [], initialProject = null } = {}) {
  const projects = new Set(projectIds);
  if (initialProject !== null && !projects.has(initialProject)) throw new TypeError("Unknown initial project");
  let current = Object.freeze({ route:"home", projectId:initialProject });
  const history = [];
  function navigate(route, projectId = current.projectId) {
    if (!SHELL_ROUTES.includes(route) || (projectId !== null && !projects.has(projectId))) return false;
    if (route === "document" && projectId === null) return false;
    if (current.route === route && current.projectId === projectId) return true;
    history.push(current);
    if (history.length > 50) history.shift();
    current = Object.freeze({ route, projectId });
    return true;
  }
  function back() {
    if (!history.length) return false;
    current = history.pop(); return true;
  }
  return Object.freeze({ navigate, back, get state(){return current;}, get canGoBack(){return history.length>0;}, get previous(){return history.at(-1)??null;} });
}
