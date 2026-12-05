import test from "node:test";
import assert from "node:assert/strict";
import { createScopeLifecycle } from "../js/shared/lifecycle/scope.js";

test("cleanup is LIFO, idempotent, and isolated per instance", () => {
  const a = createScopeLifecycle(), b = createScopeLifecycle(), calls = [];
  const release = a.addCleanup(() => calls.push("a1"));
  a.addCleanup(() => calls.push("a2"));
  a.addCleanup(() => calls.push("a3"));
  b.addCleanup(() => calls.push("b"));
  assert.equal(release(), true);
  assert.equal(release(), false);
  assert.equal(a.dispose(), true);
  assert.equal(a.dispose(), false);
  assert.deepEqual(calls, ["a1", "a3", "a2"]);
  assert.equal(a.resourceCount, 0);
  assert.equal(b.resourceCount, 1);
  b.dispose();
  assert.deepEqual(calls, ["a1", "a3", "a2", "b"]);
});

test("reset invalidates old generations, aborts work and permits new listeners", async () => {
  const scope = createScopeLifecycle(), target = new EventTarget(), calls = [];
  const old = scope.capture();
  const late = scope.guard(value => calls.push(value), old);
  scope.listen(target, "change", () => calls.push("old event"));
  target.dispatchEvent(new Event("change"));
  const next = scope.reset();
  assert.equal(old.signal.aborted, true);
  assert.equal(scope.isCurrent(old), false);
  assert.equal(scope.isCurrent(next), true);
  await Promise.resolve().then(() => late("late result"));
  scope.listen(target, "change", () => calls.push("new event"));
  target.dispatchEvent(new Event("change"));
  assert.deepEqual(calls, ["old event", "new event"]);
  scope.dispose();
  assert.equal(next.signal.aborted, true);
  assert.throws(() => scope.capture());
  assert.throws(() => scope.reset());
});

test("once and manual listener release free registrations", () => {
  const scope = createScopeLifecycle(), target = new EventTarget();
  let count = 0;
  scope.listen(target, "ping", function () { assert.equal(this, target); count++; }, { once: true });
  target.dispatchEvent(new Event("ping"));
  target.dispatchEvent(new Event("ping"));
  assert.equal(scope.resourceCount, 0);
  const release = scope.listen(target, "ping", () => count++);
  target.dispatchEvent(new Event("ping"));
  release();
  target.dispatchEvent(new Event("ping"));
  assert.equal(count, 2);
  assert.equal(scope.resourceCount, 0);
  scope.dispose();
});

test("failed cleanup does not skip others and reset remains usable", () => {
  const scope = createScopeLifecycle(), calls = [];
  scope.addCleanup(() => calls.push("remaining"));
  scope.addCleanup(() => { throw new Error("fixture failure"); });
  const old = scope.capture();
  assert.throws(() => scope.reset(), AggregateError);
  assert.deepEqual(calls, ["remaining"]);
  assert.equal(scope.isCurrent(old), false);
  assert.equal(scope.isCurrent(scope.capture()), true);
  scope.dispose();
  scope.addCleanup(() => calls.push("already disposed"));
  assert.deepEqual(calls, ["remaining", "already disposed"]);
  assert.equal(scope.resourceCount, 0);
});

test("50 open/close generations do not accumulate owned resources", () => {
  const scope = createScopeLifecycle(), target = new EventTarget();
  let count = 0;
  for (let i = 0; i < 50; i++) {
    scope.listen(target, "change", () => count++);
    scope.addCleanup(() => {});
    assert.equal(scope.resourceCount, 2);
    target.dispatchEvent(new Event("change"));
    scope.reset();
    assert.equal(scope.resourceCount, 0);
    target.dispatchEvent(new Event("change"));
  }
  assert.equal(count, 50);
  scope.dispose();
});

test("abort callbacks cannot revive an invalidated generation", () => {
  const scope = createScopeLifecycle(), old = scope.capture();
  let count = 0;
  old.signal.addEventListener("abort", scope.guard(() => count++, old));
  scope.reset();
  assert.equal(count, 0);
  scope.dispose();
});
