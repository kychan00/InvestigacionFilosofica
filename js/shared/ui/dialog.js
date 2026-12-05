import { createElement } from "../dom/elements.js";
import { createScopeLifecycle } from "../lifecycle/scope.js";
import { createButton, createIconButton } from "./button.js";
import { restoreFocus } from "./overlay.js";

export function createDialog(initial = {}, doc = globalThis.document) {
  const { coordinator } = initial;
  if (!coordinator || coordinator.document !== doc) throw new TypeError("Shared overlay coordinator required");
  const scope = createScopeLifecycle();
  const title = createElement("h2", { className: "if-ui-heading" }, doc);
  const description = createElement("p", { className: "if-ui-subtitle" }, doc);
  const copy = createElement("div", { className: "if-ui-header-copy", children: [title, description] }, doc);
  const dismiss = createIconButton({ label: "Cerrar", icon: "×", onPress: () => requestClose("button") }, doc);
  const header = createElement("header", { className: "if-ui-section-header", children: [copy, dismiss.element] }, doc);
  const body = createElement("div", { className: "if-ui-dialog-body" }, doc);
  const footer = createElement("footer", { className: "if-ui-dialog-footer" }, doc);
  const element = createElement("dialog", { className: "if-ui-dialog", children: [header, body, footer] }, doc);
  let props = {}, release = null, trigger = null;
  function update(next = {}) {
    if (scope.disposed) return;
    if ("coordinator" in next && next.coordinator !== coordinator) throw new TypeError("Coordinator is immutable");
    const p = { title: "", description: "", content: null, actions: null, busy: false, ...props, ...next };
    if (typeof p.title !== "string" || !p.title.trim() || typeof p.description !== "string") throw new TypeError("Dialog title required");
    for (const key of ["content", "actions", "initialFocus", "fallbackFocus"]) {
      if (p[key] && p[key].ownerDocument !== doc) throw new TypeError("Invalid dialog slot");
    }
    for (const key of ["onRequestClose", "onClosed"]) {
      if (p[key] != null && typeof p[key] !== "function") throw new TypeError("Invalid dialog callback");
    }
    if (p.content !== props.content) body.replaceChildren(...(p.content ? [p.content] : []));
    if (p.actions !== props.actions) footer.replaceChildren(...(p.actions ? [p.actions] : []));
    footer.hidden = !p.actions;
    title.textContent = p.title;
    description.textContent = p.description;
    description.hidden = !p.description;
    element.setAttribute("aria-label", p.title);
    element.setAttribute("aria-busy", String(Boolean(p.busy)));
    dismiss.update({ disabled: Boolean(p.busy) });
    props = p;
  }
  function finish(reason, notify = true) {
    if (!release) return false;
    const unlock = release;
    const origin = trigger;
    release = null; trigger = null;
    try { unlock(); }
    finally { restoreFocus(origin, props.fallbackFocus); }
    if (notify) props.onClosed?.(reason);
    return true;
  }
  function open({ opener = doc.activeElement } = {}) {
    if (scope.disposed) return false;
    if (release) return element.open;
    // Require mounting inside the themed root. Native top layer retains inheritance.
    if (!element.isConnected || typeof element.showModal !== "function" || element.open) return false;
    const unlock = coordinator.acquire(element);
    if (!unlock) return false;
    trigger = opener; release = unlock;
    try {
      element.showModal();
      const target = props.initialFocus && element.contains(props.initialFocus) ? props.initialFocus : dismiss.element;
      if (!target.disabled) target.focus({ preventScroll: true });
      return true;
    } catch (error) {
      try { if (element.open) element.close(); }
      finally { finish("open-error", false); }
      throw error;
    }
  }
  // Authorized controller close; user actions must use requestClose.
  function close(reason = "controller") {
    if (!release) return false;
    try { if (element.open) element.close(); }
    finally { finish(reason); }
    return true;
  }
  function requestClose(reason = "user") {
    if (!release || props.busy) return false;
    // Synchronous veto. Async workflows must veto now and close after approval.
    if (props.onRequestClose && props.onRequestClose(reason) !== true) return false;
    return close(reason);
  }
  update(initial);
  scope.listen(element, "cancel", event => { event.preventDefault(); requestClose("escape"); });
  scope.listen(element, "close", () => {
    // A native close event may arrive after reopening. Do not release a new lease.
    if (!element.open) finish("native");
  });
  return { element, body, update, open, close, requestClose, get isOpen() { return Boolean(release && element.open); },
    destroy() {
      if (scope.disposed) return;
      try { if (element.open) element.close(); }
      finally {
        try { finish("destroy", false); }
        finally { scope.dispose(); dismiss.destroy(); body.replaceChildren(); footer.replaceChildren(); element.remove(); props = {}; }
      }
    }
  };
}

export function createConfirmDialog(initial = {}, doc = globalThis.document) {
  let props = { confirmLabel: "Confirmar", cancelLabel: "Cancelar", dangerous: false, busy: false, ...initial };
  let dialog;
  const cancel = createButton({ label: props.cancelLabel, onPress: () => dialog.requestClose("cancel") }, doc);
  const confirm = createButton({ label: props.confirmLabel, variant: props.dangerous ? "danger" : "primary",
    onPress: () => { if (!props.busy) props.onConfirm?.(); } }, doc);
  const actions = createElement("div", { className: "if-ui-actions", children: [cancel.element, confirm.element] }, doc);
  dialog = createDialog({ ...props, actions, initialFocus: cancel.element }, doc);
  function update(next = {}) {
    const p = { ...props, ...next };
    if (p.onConfirm != null && typeof p.onConfirm !== "function") throw new TypeError("Invalid confirmation callback");
    if (![p.confirmLabel,p.cancelLabel].every(s => typeof s === "string" && s.trim())) throw new TypeError("Action labels required");
    dialog.update({ ...p, actions, initialFocus: cancel.element });
    props = p;
    cancel.update({ label: p.cancelLabel, disabled: p.busy });
    confirm.update({ label: p.confirmLabel, variant: p.dangerous ? "danger" : "primary", busy: p.busy, disabled: !p.onConfirm });
  }
  update(initial);
  // Confirmation never closes automatically or assumes operation success.
  return { element: dialog.element, body: dialog.body, update, open: dialog.open, close: dialog.close,
    requestClose: dialog.requestClose, get isOpen() { return dialog.isOpen; },
    destroy() { try { dialog.destroy(); } finally { cancel.destroy(); confirm.destroy(); props = {}; } }
  };
}
