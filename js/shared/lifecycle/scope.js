/**
 * Instance-owned cleanup and stale-result protection, with no global state.
 * reset() invalidates a generation; dispose() is terminal.
 * Cleanups are synchronous and must not themselves reset/dispose this scope.
 */
export function createScopeLifecycle() {
  let disposed = false;
  let draining = false;
  // Keep the controller private: callers may observe but cannot abort the scope.
  let controller = new AbortController();
  let generation = Object.freeze({ signal: controller.signal });
  const resources = new Set();

  function isCurrent(token) {
    return !disposed && !draining && token === generation;
  }

  function capture() {
    if (disposed || draining) throw new Error("Scope is not active");
    return generation;
  }

  function addCleanup(cleanup) {
    if (typeof cleanup !== "function") throw new TypeError("Cleanup must be a function");
    let active = true;
    function release() {
      if (!active) return false;
      active = false;
      resources.delete(release);
      cleanup();
      return true;
    }
    if (disposed || draining) release();
    else resources.add(release);
    return release;
  }

  function guard(callback, token = capture()) {
    if (typeof callback !== "function") throw new TypeError("Callback must be a function");
    return function (...args) {
      if (isCurrent(token)) return callback.apply(this, args);
    };
  }

  function listen(target, type, handler, options = {}) {
    const token = capture();
    if (typeof handler !== "function") throw new TypeError("Handler must be a function");
    if (!target || typeof target.addEventListener !== "function" ||
        typeof target.removeEventListener !== "function") {
      throw new TypeError("EventTarget required");
    }
    const normalized = typeof options === "boolean" ? { capture: options } : options;
    if (!normalized || typeof normalized !== "object" || "signal" in normalized) {
      throw new TypeError("Use scope-owned cancellation");
    }
    const captureFlag = Boolean(normalized.capture);
    const once = Boolean(normalized.once);
    const nativeOptions = { capture: captureFlag };
    if ("passive" in normalized) nativeOptions.passive = Boolean(normalized.passive);
    let release;
    const wrapped = function (event) {
      if (!isCurrent(token)) return;
      if (once) release();
      handler.call(this, event);
    };
    target.addEventListener(type, wrapped, nativeOptions);
    release = addCleanup(() => target.removeEventListener(type, wrapped, captureFlag));
    return release;
  }

  function drain(terminal) {
    if (draining) throw new Error("Scope transition already in progress");
    if (disposed) {
      if (terminal) return false;
      throw new Error("Scope disposed");
    }
    draining = true;
    if (terminal) disposed = true;
    const failures = [];
    try {
      controller.abort();
      // Reverse acquisition order. A failed cleanup must not stop the others.
      for (const release of [...resources].reverse()) {
        try { release(); } catch (error) { failures.push(error); }
      }
    } finally {
      resources.clear();
      if (!terminal) {
        controller = new AbortController();
        generation = Object.freeze({ signal: controller.signal });
      }
      draining = false;
    }
    if (failures.length) throw new AggregateError(failures, "Scope cleanup failed");
    return terminal ? true : generation;
  }

  return Object.freeze({
    capture, isCurrent, guard, addCleanup, listen,
    reset: () => drain(false),
    dispose: () => drain(true),
    get disposed() { return disposed; },
    get resourceCount() { return resources.size; }
  });
}
