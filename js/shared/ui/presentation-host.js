import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";
import { createButton } from "./button.js";
import { createDialog } from "./dialog.js";
import { createDrawer } from "./drawer.js";
import { createSplitPane, resolveSplitLayout } from "./split-pane.js";
import { createOpenModeMenu, normalizeModes } from "./open-mode-menu.js";
import { resolvePresentation } from "./presentation-policy.js";
import { restoreFocus } from "./overlay.js";

// One active consultation per host; caller owns main and content Nodes.
// No router, auth, editor, persistence or asynchronous data loading here.
export function createPresentationHost({ main, inlineSlot, coordinator, fallbackFocus, onState, canLeaveMain } = {}, doc = globalThis.document) {
  if (!main || main.ownerDocument !== doc || !inlineSlot || !main.contains(inlineSlot) || main === inlineSlot ||
      !coordinator || coordinator.document !== doc || (fallbackFocus && fallbackFocus.ownerDocument !== doc)) throw new TypeError("Valid host slots and coordinator required");
  if (onState != null && typeof onState !== "function" || canLeaveMain != null && typeof canLeaveMain !== "function") throw new TypeError("Invalid host callback");
  const scope = createScopeLifecycle();
  let current = null, width = 0, transitioning = false, observing = false;
  const heading = createElement("h2", { className: "if-ui-heading", attrs: { tabindex: -1 } }, doc);
  const menu = createOpenModeMenu({ onChange: mode => changeMode(mode) }, doc);
  const back = createButton({ label: "Volver", onPress: () => requestClose("button") }, doc);
  const tools = createElement("div", { className: "if-ui-presentation-tools", children: [menu.element, back.element] }, doc);
  const content = createElement("div", { className: "if-ui-presentation-content" }, doc);
  const view = createElement("section", { className: "if-ui-presentation-view", children: [heading, tools, content] }, doc);
  const full = createElement("section", { className: "if-ui-presentation-full", attrs: { hidden: true } }, doc);
  const localNotice = createElement("p", { className: "if-ui-presentation-notice", attrs: { role: "status", "aria-live": "polite", hidden: true } }, doc);
  view.appendChild(localNotice);
  const notice = createElement("p", { className: "if-ui-presentation-notice", attrs: { role: "status", "aria-live": "polite", hidden: true } }, doc);
  const drawer = createDrawer({ title: "Consulta", fallbackFocus, onRequestClose: () => { requestClose("button"); return false; } }, doc);
  const split = createSplitPane({ main, side: drawer.element, sideVisible: false }, doc);
  const dialog = createDialog({ title: "Consulta", coordinator, fallbackFocus,
    onRequestClose: reason => { requestClose(reason); return false; },
    onClosed: () => {
      // Native/external close is exceptional; preserve content, never discard.
      if (!transitioning && current?.effectiveMode === "modal") recoverNativeClose();
    }
  }, doc);
  const element = createElement("div", { className: "if-ui-presentation-host", children: [notice, split.element, full, dialog.element] }, doc);

  function state() {
    return current ? { id: current.id, requestedMode: current.requestedMode, effectiveMode: current.effectiveMode } : null;
  }
  function publish() {
    try { onState?.(state()); } catch { message("No se pudo actualizar el estado de navegación."); }
  }
  function message(text = "") {
    const inView = Boolean(current);
    notice.textContent = inView ? "" : text; notice.hidden = inView || !text;
    localNotice.textContent = inView ? text : ""; localNotice.hidden = !inView || !text;
  }
  function target(mode) { return { inline: inlineSlot, side: drawer.body, modal: dialog.body, full }[mode]; }
  function resolve(item, requestedMode) {
    return resolvePresentation({ requestedMode, supportedModes: item.supportedModes, width,
      inlineAvailable: inlineSlot.isConnected, modalAvailable: typeof dialog.element.showModal === "function" && (!coordinator.busy || dialog.isOpen) });
  }
  function movable(item, reason, nextMode) {
    return item.canSuspend ? item.canSuspend({ reason, nextMode }) === true : item.readOnly === true;
  }
  function refresh(item) {
    heading.textContent = item.title;
    heading.hidden = ["side", "modal"].includes(item.effectiveMode);
    menu.update({ modes: item.supportedModes, requestedMode: item.requestedMode });
    back.update({ label: item.effectiveMode === "full" ? "Volver al trabajo" : "Cerrar consulta" });
    message(item.requestedMode !== item.effectiveMode ? "La presentación se adaptó al espacio disponible. Su preferencia se conserva." : "");
  }
  function show(mode, item) {
    if (mode === "modal") {
      dialog.update({ title: item.title });
      if (!dialog.open({ opener: item.opener })) throw new Error("Modal unavailable");
    }
    if (mode === "side") {
      drawer.update({ title: item.title });
      drawer.open({ trigger: item.opener });
      split.update({ sideVisible: true });
      split.measure(width);
    }
    if (mode === "full") full.hidden = false;
  }
  function hideExcept(mode) {
    if (mode !== "modal") dialog.close("transition");
    if (mode !== "side") { drawer.close(); split.update({ sideVisible: false }); }
    full.hidden = mode !== "full";
    split.element.hidden = mode === "full";
  }
  function move(item, mode) {
    show(mode, item); // Can fail before touching the old node.
    target(mode).appendChild(view); // Native move, not clone.
    hideExcept(mode);
  }
  function safeFocus(node) {
    try { node?.focus({ preventScroll: true }); } catch { /* focus is best effort */ }
  }
  function recoverNativeClose() {
    const item = current;
    if (!item) return;
    // Exceptional recovery keeps even unsuspendable content reachable in place.
    // Reopen the same native dialog, rather than reparent a live editor.
    try { if (dialog.open({ opener: item.opener })) return; } catch { /* fallback below */ }
    // Last-resort visible recovery container: never discard the node.
    transitioning = true;
    try {
      full.hidden = false; full.appendChild(view); hideExcept("full");
      item.effectiveMode = "full"; refresh(item);
      message("La ventana se cerró inesperadamente. El contenido se conservó en una vista de recuperación.");
    } finally { transitioning = false; }
    publish();
  }
  function open(item, requestedMode = item?.defaultMode) {
    if (scope.disposed || transitioning || !element.isConnected) return false;
    if (!item || typeof item.id !== "string" || !item.id || typeof item.title !== "string" || !item.title.trim() ||
        !item.node || item.node.ownerDocument !== doc || item.node.isConnected ||
        (item.canSuspend != null && typeof item.canSuspend !== "function") ||
        (item.readOnly !== true && typeof item.canSuspend !== "function")) throw new TypeError("Invalid detached presentation content");
    const supportedModes = normalizeModes(item.supportedModes);
    const next = { ...item, supportedModes, requestedMode, effectiveMode: null, opener: item.opener ?? doc.activeElement };
    if (current) { message("Cierre la consulta actual antes de abrir otra."); return false; }
    const mode = resolve(next, requestedMode);
    if (!mode || mode === "full" && canLeaveMain && canLeaveMain() !== true) { message("Esta presentación no está disponible."); return false; }
    transitioning = true;
    try {
      content.replaceChildren(next.node);
      move(next, mode);
      next.effectiveMode = mode; current = next; refresh(next);
      if (mode === "full") safeFocus(heading);
    } catch {
      view.remove(); content.replaceChildren(); hideExcept(null); current = null;
      message("No se pudo abrir la consulta. Puede intentarlo nuevamente.");
      return false;
    } finally { transitioning = false; }
    publish(); return true;
  }
  function changeMode(requestedMode) {
    if (!current || scope.disposed || transitioning) return false;
    const item = current, oldMode = item.effectiveMode, oldRequested = item.requestedMode;
    const mode = resolve(item, requestedMode);
    if (!mode) { message("Esta presentación no está disponible."); return false; }
    if (mode !== oldMode && (!movable(item, "mode", mode) || mode === "full" && canLeaveMain && canLeaveMain() !== true)) {
      message("Termine la edición actual antes de cambiar la presentación."); return false;
    }
    if (mode === oldMode) {
      item.requestedMode = requestedMode; refresh(item); publish(); return true;
    }
    const focused = view.contains(doc.activeElement) ? doc.activeElement : null;
    transitioning = true;
    try {
      move(item, mode);
      item.requestedMode = requestedMode; item.effectiveMode = mode; refresh(item);
      if (focused?.isConnected) safeFocus(focused);
      else if (mode === "full") safeFocus(heading);
    } catch {
      item.requestedMode = oldRequested; item.effectiveMode = oldMode;
      try { move(item, oldMode); refresh(item); safeFocus(focused); }
      catch {
        // Keep the single node reachable even if the previous container fails.
        full.hidden = false; full.appendChild(view); hideExcept("full");
        item.effectiveMode = "full"; refresh(item);
      }
      message("No se pudo cambiar la presentación. El contenido se conservó.");
      return false;
    } finally { transitioning = false; }
    publish(); return true;
  }
  function requestClose(reason = "user") {
    if (!current || transitioning || scope.disposed) return false;
    const item = current;
    if (!movable(item, reason, null)) { message("Hay cambios pendientes. Resuélvalos antes de cerrar."); return false; }
    transitioning = true;
    try {
      const restore = view.contains(doc.activeElement) || ["modal", "full"].includes(item.effectiveMode);
      hideExcept(null); view.remove(); content.replaceChildren(); current = null; message();
      if (restore) restoreFocus(item.opener, fallbackFocus);
    } finally { transitioning = false; }
    publish(); return true;
  }
  function measure(availableWidth) {
    if (scope.disposed) return false;
    resolveSplitLayout(availableWidth);
    width = availableWidth;
    split.measure(width);
    if (current && resolve(current, current.requestedMode) !== current.effectiveMode) return changeMode(current.requestedMode);
    return true;
  }
  function mount() {
    if (scope.disposed || observing || !element.isConnected) return false;
    const RO = doc.defaultView?.ResizeObserver;
    if (typeof RO !== "function") return false;
    const observer = new RO(scope.guard(entries => {
      const entry = entries.find(e => e.target === element);
      if (entry) measure(entry.contentRect.width);
    }));
    observer.observe(element); observing = true;
    scope.addCleanup(() => { observer.disconnect(); observing = false; });
    return true;
  }
  return { element, open, changeMode, requestClose, measure, mount, get state() { return state(); },
    destroy() {
      if (scope.disposed) return;
      // Scope teardown is forced; application owns any pending draft/recovery.
      transitioning = true;
      try { scope.dispose(); }
      finally {
        try { dialog.destroy(); }
        finally { drawer.destroy(); split.destroy(); menu.destroy(); back.destroy(); view.remove(); content.replaceChildren(); element.remove(); current = null; }
      }
    }
  };
}
