import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";

export function resolveSplitLayout(width, { mainMin = 480, sideMin = 320, gap = 16, sideVisible = true } = {}) {
  if (![width,mainMin,sideMin,gap].every(v => Number.isFinite(v) && v >= 0) || mainMin < 1 || sideMin < 1) throw new TypeError("Invalid dimensions");
  if (!sideVisible) return "single";
  return width >= mainMin + sideMin + gap ? "split" : "stacked";
}

// No width measurement at import. CSS fallback is stacked; host can choose
// a contextual sheet/full view using the layout callback in the next phase.
export function createSplitPane(initial = {}, doc = globalThis.document) {
  const scope = createScopeLifecycle();
  const main = createElement("div", { className: "if-ui-split-main" }, doc);
  const side = createElement("div", { className: "if-ui-split-side" }, doc);
  const element = createElement("div", { className: "if-ui-split", children: [main, side] }, doc);
  let props = {}, width = 0, layout = null, observing = false;
  function renderLayout() {
    const next = resolveSplitLayout(width, props);
    element.className = "if-ui-split if-ui-split--" + next;
    element.style.setProperty("--if-ui-split-main-min", props.mainMin + "px");
    element.style.setProperty("--if-ui-split-side-min", props.sideMin + "px");
    element.style.setProperty("--if-ui-split-gap", props.gap + "px");
    side.hidden = !props.sideVisible;
    if (layout !== next) { layout = next; props.onLayout?.(next); }
    return layout;
  }
  function update(next = {}) {
    if (scope.disposed) return;
    const p = { mainMin: 480, sideMin: 320, gap: 16, sideVisible: true, main: null, side: null, ...props, ...next };
    resolveSplitLayout(width, p);
    for (const key of ["main","side"]) if (p[key] && p[key].ownerDocument !== doc) throw new TypeError("Invalid slot");
    if (p.main && p.main === p.side) throw new TypeError("Slots must be distinct");
    if (p.onLayout != null && typeof p.onLayout !== "function") throw new TypeError("Invalid callback");
    if (p.main !== props.main) main.replaceChildren(...(p.main ? [p.main] : []));
    if (p.side !== props.side) side.replaceChildren(...(p.side ? [p.side] : []));
    props = p; return renderLayout();
  }
  function measure(availableWidth) {
    if (scope.disposed) return;
    resolveSplitLayout(availableWidth, props);
    width = availableWidth; return renderLayout();
  }
  function mount() {
    if (scope.disposed || observing || !element.isConnected) return false;
    const RO = doc.defaultView?.ResizeObserver;
    if (typeof RO !== "function") return false; // safe stacked layout without observer
    const observer = new RO(scope.guard(entries => {
      const entry = entries.find(e => e.target === element);
      if (entry) measure(entry.contentRect.width);
    }));
    observer.observe(element); observing = true;
    scope.addCleanup(() => { observer.disconnect(); observing = false; });
    return true;
  }
  update(initial);
  return { element, main, side, update, measure, mount, get layout() { return layout; },
    destroy() { if (scope.disposed) return; try { scope.dispose(); } finally { main.replaceChildren(); side.replaceChildren(); element.remove(); props = {}; } }
  };
}
