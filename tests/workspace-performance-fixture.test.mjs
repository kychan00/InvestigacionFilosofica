import test from "node:test";
import assert from "node:assert/strict";
import {createBlockDocument} from "../js/workspace/domain/block-document.js";
import {populatePerformanceFixture} from "../scripts/qa/workspace-editor-spike/fixture.mjs";
import {createRichProjection} from "../js/workspace/application/rich-editor-projection.js";
test("performance fixture contains exactly 150 canonical blocks with unique IDs",()=>{const d=populatePerformanceFixture(createBlockDocument({pageId:"spike-page",scope:{scopeKind:"project",projectId:"spike-project"}}));assert.equal(d.active().length,150);assert.equal(new Set(d.active().map(b=>b.id)).size,150);assert.equal(new Set(d.active().map(b=>b.type)).size,10);const p=createRichProjection(d);assert.equal(p.read(p.json).length,150);});
