import test from "node:test";
import assert from "node:assert/strict";
import { createElement, safeHttpUrl } from "../js/shared/dom/elements.js";

// Minimal DOM double tests factory contracts, not browser layout or accessibility.
function fixtureDocument() {
  const doc = {
    createElement(tag) {
      const attributes = new Map();
      return {
        tag, ownerDocument: doc, attributes, textContent: "", children: [],
        setAttribute(k, v) { attributes.set(k, v); },
        removeAttribute(k) { attributes.delete(k); },
        appendChild(n) { this.children.push(n); }
      };
    },
    createTextNode(text) { return { ownerDocument: doc, textContent: text }; }
  };
  return doc;
}

test("text is not interpreted as markup, buttons are non-submitting by default", () => {
  const doc = fixtureDocument();
  const node = createElement("button", { text: "<img src=x onerror=alert(1)>", attrs: {
    "aria-expanded": false, disabled: true, hidden: false
  } }, doc);
  assert.equal(node.textContent, "<img src=x onerror=alert(1)>");
  assert.equal(node.attributes.get("type"), "button");
  assert.equal(node.attributes.get("aria-expanded"), "false");
  assert.equal(node.attributes.get("disabled"), "");
  assert.equal(node.attributes.has("hidden"), false);
});

test("children are text or trusted nodes and instances are independent", () => {
  const doc = fixtureDocument();
  const child = createElement("strong", { text: "Nota" }, doc);
  const a = createElement("div", { children: ["<b>", child, 7] }, doc);
  const b = createElement("div", {}, doc);
  assert.deepEqual(a.children.map(n => n.textContent), ["<b>", "Nota", "7"]);
  assert.equal(b.children.length, 0);
  assert.throws(() => createElement("div", { text: "x", children: [child] }, doc));
  assert.throws(() => createElement("div", { children: [createElement("p", {}, fixtureDocument())] }, doc));
});

test("reject executable elements, attributes and control types", () => {
  const doc = fixtureDocument();
  for (const tag of ["script", "iframe", "style", "object", "svg"]) {
    assert.throws(() => createElement(tag, {}, doc));
  }
  for (const name of ["onclick", "onerror", "innerHTML", "style", "srcdoc", "formaction", "src"]) {
    assert.throws(() => createElement("button", { attrs: { [name]: "x" } }, doc));
  }
  assert.throws(() => createElement("input", { attrs: { type: "file" } }, doc));
  assert.throws(() => createElement("button", { attrs: { disabled: "false" } }, doc));
});

test("HTTP(S) links only, relative links require a trusted base", () => {
  assert.equal(safeHttpUrl("https://example.org/a"), "https://example.org/a");
  assert.equal(safeHttpUrl("notes", "https://example.org/project/"), "https://example.org/project/notes");
  for (const value of ["javascript:alert(1)", "data:text/html,x", "file:///tmp/a",
    "https://user:pass@example.org", "//example.org", " https://example.org",
    "java\nscript:alert(1)", "https:\\\\example.org", "/notes"]) {
    assert.throws(() => safeHttpUrl(value));
  }
  assert.throws(() => safeHttpUrl("javascript:alert(1)", "https://example.org/"));
  assert.throws(() => safeHttpUrl("notes", "file:///tmp/"));
  const doc = fixtureDocument();
  assert.equal(createElement("a", { attrs: { href: "https://example.org/" } }, doc).attributes.get("href"), "https://example.org/");
  assert.throws(() => createElement("a", { attrs: { href: "javascript:alert(1)" } }, doc));
});
