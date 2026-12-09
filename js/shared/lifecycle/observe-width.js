// ResizeObserver measures; animation frames commit. Never mutate layout inside
// a ResizeObserver delivery. Ignore height-only notifications and coalesce bursts.
export function observeWidth(element, onWidth, scope) {
  if (typeof onWidth !== "function" || !scope?.capture) throw new TypeError("Width callback and lifecycle required");
  const win = element?.ownerDocument?.defaultView;
  if (!element?.isConnected || typeof win?.ResizeObserver !== "function" ||
      typeof win.requestAnimationFrame !== "function" || typeof win.cancelAnimationFrame !== "function") return null;
  const token = scope.capture();
  let frame = null, pending = null, delivered = null, active = true;
  const observer = new win.ResizeObserver(entries => {
    if (!active || !scope.isCurrent(token)) return;
    const entry = entries.find(e => e.target === element);
    const width = entry?.contentRect?.width;
    if (!Number.isFinite(width) || width < 0) return;
    pending = width;
    if (frame !== null || pending === delivered) return;
    frame = win.requestAnimationFrame(() => {
      frame = null;
      if (!active || !scope.isCurrent(token) || !element.isConnected || pending === delivered) return;
      delivered = pending;
      onWidth(delivered);
    });
  });
  try { observer.observe(element); }
  catch (error) { observer.disconnect(); throw error; }
  return scope.addCleanup(() => {
    active = false;
    observer.disconnect();
    if (frame !== null) win.cancelAnimationFrame(frame);
    frame = null; pending = null;
  });
}
