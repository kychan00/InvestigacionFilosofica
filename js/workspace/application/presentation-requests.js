import { createScopeLifecycle } from "../../shared/lifecycle/scope.js";

// Data loading belongs to application. Loader must return caller-owned detached
// Nodes/descriptors; discard releases unused resources, not persisted data.
export function createPresentationRequests({ host, load, discard = () => {}, onError = () => {} }) {
  if (!host || typeof host.open !== "function" || typeof load !== "function" ||
      typeof discard !== "function" || typeof onError !== "function") throw new TypeError("Invalid presentation request ports");
  const scope = createScopeLifecycle();
  async function requestOpen(ref, mode) {
    if (scope.disposed) return false;
    const token = scope.reset();
    let item, owned = false;
    function release() { if (owned) { owned = false; discard(item); } }
    try {
      item = await load(ref, { signal: token.signal }); owned = true;
      if (!scope.isCurrent(token)) { release(); return false; }
      if (!host.open(item, mode)) { release(); return false; }
      owned = false; return true;
    } catch (error) {
      try { release(); } catch { /* caller cleanup failed; do not retry it */ }
      if (scope.isCurrent(token)) onError(error);
      return false;
    }
  }
  return { requestOpen, cancel() { if (!scope.disposed) scope.reset(); },
    destroy() { scope.dispose(); } };
}
