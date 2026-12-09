import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";
import { createIconButton } from "./button.js";
import { createSectionHeader } from "./panel.js";
import { restoreFocus } from "./overlay.js";

// In-flow, non-modal inspector. Compact modal sheets are composed by PresentationHost.
export function createDrawer(initial = {}, doc = globalThis.document) {
  const scope = createScopeLifecycle();
  let props = {}, opener = null;
  const closeButton = createIconButton({ label: "Cerrar panel", icon: "×", onPress: () => requestClose() }, doc);
  const header = createSectionHeader({ title: "", actions: closeButton.element }, doc);
  const body = createElement("div", { className: "if-ui-drawer-body" }, doc);
  const element = createElement("aside", { className: "if-ui-drawer", attrs: { hidden: true }, children: [header.element, body] }, doc);
  function update(next = {}) {
    if (scope.disposed) return;
    const p = { title: "", content: null, busy: false, ...props, ...next };
    if (typeof p.title !== "string" || !p.title.trim()) throw new TypeError("Drawer title required");
    if (p.content && p.content.ownerDocument !== doc) throw new TypeError("Invalid content");
    if (p.onRequestClose != null && typeof p.onRequestClose !== "function") throw new TypeError("Invalid callback");
    header.update({ title: p.title });
    element.setAttribute("aria-label", p.title);
    closeButton.update({ disabled: Boolean(p.busy) });
    if (p.content !== props.content) body.replaceChildren(...(p.content ? [p.content] : []));
    props = p;
  }
  function open({ trigger = doc.activeElement, focus = false } = {}) {
    if (scope.disposed) return false;
    if (!element.hidden) return true;
    opener = trigger; element.hidden = false;
    if (focus && !closeButton.element.disabled) closeButton.element.focus({ preventScroll: true });
    return true;
  }
  function close() {
    if (element.hidden) return false;
    const restore = element.contains(doc.activeElement);
    element.hidden = true;
    if (restore) restoreFocus(opener, props.fallbackFocus);
    opener = null;
    return true;
  }
  function requestClose() {
    if (props.busy || (props.onRequestClose && props.onRequestClose("button") !== true)) return false;
    return close();
  }
  update(initial);
  return { element, body, update, open, close, requestClose,
    destroy() { if (scope.disposed) return; try { close(); } finally { scope.dispose(); header.destroy(); closeButton.destroy(); body.replaceChildren(); element.remove(); props = {}; } }
  };
}
