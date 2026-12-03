// One coordinator per workspace/document. No import-time global state.
export function createOverlayCoordinator(doc = globalThis.document) {
  if (!doc?.documentElement?.style) throw new TypeError("Document required");
  let active = null;
  function acquire(owner) {
    if (!owner || active) return null;
    const style = doc.documentElement.style;
    const previous = style.getPropertyValue("overflow");
    const priority = style.getPropertyPriority("overflow");
    const lease = {};
    active = lease;
    try { style.setProperty("overflow", "hidden"); }
    catch (error) { active = null; throw error; }
    return () => {
      if (active !== lease) return false;
      try {
        if (previous) style.setProperty("overflow", previous, priority);
        else style.removeProperty("overflow");
      } finally { active = null; }
      return true;
    };
  }
  return Object.freeze({ document: doc, acquire, get busy() { return active !== null; } });
}

export function restoreFocus(trigger, fallback) {
  for (const node of [trigger, fallback]) {
    if (!node?.isConnected || node.disabled || typeof node.focus !== "function") continue;
    try {
      node.focus({ preventScroll: true });
      if (node.ownerDocument.activeElement === node) return true;
    } catch { /* Try the contextual fallback. */ }
  }
  return false;
}
