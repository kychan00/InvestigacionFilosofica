import test from "node:test";
import assert from "node:assert/strict";
import { buildDialnetSearchUrl } from "../src/core/dialnet-search.js";

const item = { type: "journal-article", title: "Arte y negatividad: releyendo a Adorno", authors: [{ name: "María Pérez" }] };
test("searches public Dialnet by title and first author, independently of DOI", () => {
  const result = new URL(buildDialnetSearchUrl(item));
  assert.equal(result.origin, "https://dialnet.unirioja.es");
  assert.equal(result.pathname, "/buscar/documentos");
  assert.equal(result.searchParams.get("querysDismax.DOCUMENTAL_TODO"), '"Arte y negatividad: releyendo a Adorno" "María Pérez"');
  assert.equal(buildDialnetSearchUrl({ ...item, doi: "10.1234/broken" }), result.href);
});
test("supports title-only search for any document type and skips blank titles", () => {
  assert.ok(buildDialnetSearchUrl({ type: "article", title: "Ética" }));
  for (const type of ["book", "book-chapter", "thesis", "dissertation", "preprint", "conference-paper", "unknown", "", undefined, null]) {
    assert.equal(buildDialnetSearchUrl({ ...item, type }), buildDialnetSearchUrl(item));
  }
  assert.ok(buildDialnetSearchUrl({ title: "Kant y el problema de la metafísica" }));
  assert.equal(buildDialnetSearchUrl({ title: 42 }), null);
  assert.equal(buildDialnetSearchUrl({ ...item, title: "  " }), null);
  assert.equal(buildDialnetSearchUrl(null), null);
});
test("keeps arbitrary record data inside a single encoded query parameter", () => {
  const url = new URL(buildDialnetSearchUrl({ ...item, title: 'A & B "OR" <script>? #', authors: [] }));
  assert.equal(url.searchParams.size, 1);
  assert.equal(url.hash, "");
  assert.equal(url.origin, "https://dialnet.unirioja.es");
});
