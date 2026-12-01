import { checkAtlasNavigation } from "./research-atlas-navigation-check.mjs";
import assert from "node:assert/strict";
import {mkdir} from "node:fs/promises";
import {chromium} from "playwright";

const BASE =
  process.env.RESEARCH_ATLAS_BASE_URL ||
  "http://127.0.0.1:4173/";

function makeResponse(count = 20) {
  const families = [
    "Freedom and autonomy in Kant",
    "Moral freedom and autonomy after Kant",
    "Logic and ontology in Quine",
    "Ontological commitment and logical form",
    "Aura and reproducibility in Walter Benjamin"
  ];

  const results = Array.from({length: count}, (_, index) => {
    const id = "openalex-W" + String(700000 + index);
    return {
      id,
      title: families[index % families.length] + " " + String(index + 1),
      authors: [{name: "Atlas Author " + String(index % 7 + 1)}],
      year: 1990 + index % 30,
      type: "article",
      language: index % 3 === 0 ? "es" : "en",
      doi: index % 4 === 0 ? "10.5555/ra9." + String(index) : null,
      isbn: [],
      topics: [],
      providers: ["OpenAlex Philosophy"],
      sourceRecords: [{
        provider: "OpenAlex Philosophy",
        sourceId: id,
        query: "libertad en Kant",
        rank: index + 1
      }],
      matchedQueries: [{
        query: "libertad en Kant",
        weight: 1,
        type: "original"
      }],
      urls: {},
      institutionalLinks: []
    };
  });

  return {
    query: "libertad en Kant",
    parsed: {},
    expansions: [{
      query: "libertad en Kant",
      weight: 1,
      type: "original"
    }],
    results,
    errors: [],
    stats: {
      appearances: count,
      unique: count,
      merged: 0,
      providers: {"OpenAlex Philosophy": count}
    }
  };
}

await mkdir("artifacts/research-atlas-ra9", {recursive: true});
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"]
});

try {
  for (const [name, width, height] of [
    ["phone", 390, 844],
    ["tablet", 768, 1024],
    ["desktop", 1440, 920]
  ]) {
    const context = await browser.newContext({
      viewport: {width, height},
      deviceScaleFactor: 1,
      isMobile: width < 800,
      hasTouch: width < 800
    });

    const page = await context.newPage();
    const externalRequests = [];

    page.on("request", request => {
      const url = request.url();
      if (!url.startsWith(BASE)) externalRequests.push(url);
    });

    await page.route("**/*", route => {
      const url = route.request().url();
      if (url.startsWith(BASE)) {
        route.continue();
      } else {
        route.abort();
      }
    });

    await page.goto(BASE, {waitUntil: "domcontentloaded"});
    await page.waitForTimeout(250);
    // Verify real DOM identity and event handlers across incremental rendering.
    await page.evaluate(async () => {
      const { reconcileResultMarkup } = await import("./js/result-card-reconcile.js");
      const root = document.createElement("div");
      const card = '<article class="result-card" data-result-card-key="fixture:1"><button>Ver ficha</button></article>';
      const second = '<article class="result-card" data-result-card-key="fixture:2"><button>Ver ficha</button></article>';
      reconcileResultMarkup(root, card);
      const first = root.firstElementChild;
      let clicks = 0;
      first.querySelector("button").addEventListener("click", () => clicks++);
      reconcileResultMarkup(root, card + second);
      if (root.firstElementChild !== first) throw Error("unchanged card was replaced");
      first.querySelector("button").click();
      if (clicks !== 1) throw Error("card action listener lost");
      reconcileResultMarkup(root, second + card);
      if (root.lastElementChild !== first) throw Error("card identity lost on reorder");
      reconcileResultMarkup(root, card.replace("Ver ficha", "Updated"));
      if (root.firstElementChild === first || root.children.length !== 1) throw Error("changed card not refreshed");
      const skeleton = '<div class="search-loading-grid"><div class="search-loading-card">Placeholder</div></div>';
      const progress = label => '<div class="search-live-progress"><span class="search-live-spinner"></span><div><strong>'+label+'</strong></div></div>';
      reconcileResultMarkup(root, progress("1 s") + skeleton);
      const spinner = root.querySelector(".search-live-spinner"), grid = root.lastElementChild;
      reconcileResultMarkup(root, progress("2 s") + skeleton);
      if (root.querySelector(".search-live-spinner") !== spinner || root.lastElementChild !== grid) throw Error("loading skeleton or spinner remounted");
      if (!root.textContent.includes("2 s")) throw Error("progress text not updated");
      reconcileResultMarkup(root, card + card);
      const duplicates = [...root.children];
      reconcileResultMarkup(root, card);
      if (duplicates.includes(root.firstElementChild)) throw Error("ambiguous identity reused");
    });
    externalRequests.length = 0;

    await page.evaluate(response => {
      document.querySelector("#research-workspace")?.classList.remove("hidden");
      window.dispatchEvent(new CustomEvent("research-atlas:reset", {
        detail: {query: response.query}
      }));
      window.dispatchEvent(new CustomEvent("research-atlas:search-response", {
        detail: {
          response,
          phase: "complete",
          searchMode: "traditional"
        }
      }));
    }, makeResponse(20));

    await page.waitForFunction(() =>
      document.querySelector("#research-atlas-count")?.textContent === "20"
    );

    assert.equal(
      await page.locator("#research-view-results").getAttribute("aria-selected"),
      "true"
    );
    assert.equal(
      await page.locator("#research-atlas-panel").evaluate(el => el.classList.contains("hidden")),
      true
    );

    const beforeToggleRequests = externalRequests.length;

    await page.locator("#research-view-atlas").click();
    await page.waitForTimeout(80);

    assert.equal(
      await page.locator("#research-view-atlas").getAttribute("aria-selected"),
      "true"
    );
    assert.equal(
      await page.locator("#research-results-panel").evaluate(el => el.classList.contains("hidden")),
      true
    );
    assert.equal(
      await page.locator("#research-atlas-panel").evaluate(el => el.classList.contains("hidden")),
      false
    );

    assert.equal(
      externalRequests.length,
      beforeToggleRequests,
      "opening Atlas must not create additional external network requests"
    );

    const geometry = await page.evaluate(() => {
      const rect = selector => {
        const box = document.querySelector(selector).getBoundingClientRect();
        return {
          left: box.left,
          right: box.right,
          width: box.width,
          height: box.height
        };
      };
      return {
        viewport: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        switcher: rect("#research-view-switch"),
        panel: rect("#research-atlas-panel"),
        stage: rect("#research-atlas-stage"),
        canvas: rect("#research-atlas-canvas"),
        listCount: document.querySelectorAll("#research-atlas-list button").length
      };
    });

    assert.ok(
      geometry.scrollWidth <= geometry.viewport + 2,
      name + " horizontal overflow: " + JSON.stringify(geometry)
    );
    for (const key of ["switcher", "panel", "stage", "canvas"]) {
      assert.ok(
        geometry[key].left >= -2 &&
        geometry[key].right <= geometry.viewport + 2,
        name + " clipped " + key + ": " + JSON.stringify(geometry[key])
      );
    }
    assert.ok(geometry.stage.width >= 250);
    assert.ok(geometry.listCount >= 20);

    await page.locator("#research-atlas-filter").fill("Quine");
    await page.waitForTimeout(30);
    const filteredCount = await page.locator("#research-atlas-list button").count();
    assert.ok(filteredCount > 0 && filteredCount < geometry.listCount);

    await page.locator("#research-atlas-filter").fill("");

    const beforeMainFilter = await page.locator("#research-atlas-list button").count();

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("research-atlas:filter-results", {
        detail: {
          visibleIdentityKeys: [
            "openalex:w700000",
            "openalex:w700001",
            "openalex:w700002",
            "openalex:w700003",
            "openalex:w700004"
          ],
          visibleCount: 5,
          totalCount: 20
        }
      }));
    });

    await page.waitForTimeout(30);

    const afterMainFilter = await page.locator("#research-atlas-list button").count();

    assert.ok(
      afterMainFilter > 0 && afterMainFilter < beforeMainFilter,
      name + " main filters must reduce Atlas visibility without a new search"
    );

    assert.match(
      await page.locator("#research-atlas-sync-status").innerText(),
      /5 de 20 obras visibles/
    );

    await page.evaluate(() => {
      window.dispatchEvent(new CustomEvent("research-atlas:filter-results", {
        detail: {
          visibleIdentityKeys: Array.from({length: 20}, (_, index) =>
            "openalex:w" + String(700000 + index)
          ),
          visibleCount: 20,
          totalCount: 20
        }
      }));
    });

    await page.waitForTimeout(30);

    await page.locator("#research-atlas-list button").first().click();
    await page.waitForFunction(() =>
      document.querySelector("#research-atlas-detail")?.textContent?.includes("¿Por qué está aquí?")
    );

    const beforeZoom = await page.locator("#research-atlas-zoom").innerText();
    await page.locator("#research-atlas-zoom-in").click();
    await page.waitForTimeout(30);
    const afterZoom = await page.locator("#research-atlas-zoom").innerText();
    assert.notEqual(afterZoom, beforeZoom);
    await checkAtlasNavigation({
      page, context, canvasSelector: "#research-atlas-canvas",
      zoomSelector: "#research-atlas-zoom", detailSelector: "#research-atlas-detail",
      touch: width < 800
    });

    await page.locator("#research-view-results").click();
    assert.equal(
      await page.locator("#research-view-results").getAttribute("aria-selected"),
      "true"
    );

    // Test the delegated action with the exact identity of a known fixture.
    // The separate static contract verifies that actual result cards emit it.
    await page.evaluate(() => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "Ver en atlas";
      button.dataset.researchAtlasWork = "openalex:w700001";
      document.querySelector("#results").append(button);
      document.querySelector("#research-atlas-filter").value = "Quine";
      document.querySelector("#research-atlas-filter").dispatchEvent(new Event("input"));
    });
    await page.locator('[data-research-atlas-work="openalex:w700001"]').click();
    await page.waitForFunction(() => {
      const title = document.querySelector("#research-atlas-detail .research-atlas-detail-title");
      return title?.textContent === "Moral freedom and autonomy after Kant 2";
    });
    assert.equal(await page.locator("#research-view-atlas").getAttribute("aria-selected"), "true");
    assert.equal(await page.locator("#research-atlas-filter").inputValue(), "");
    assert.ok(parseInt(await page.locator("#research-atlas-zoom").innerText(), 10) >= 200);
    await page.locator("#research-view-results").click();

    // A click arriving during asynchronous topology construction is queued.
    await page.evaluate(response => {
      window.dispatchEvent(new CustomEvent("research-atlas:reset", { detail: { query: response.query } }));
      window.dispatchEvent(new CustomEvent("research-atlas:search-response", {
        detail: { response, phase: "complete", searchMode: "traditional" }
      }));
      document.querySelector('[data-research-atlas-work="openalex:w700001"]').click();
    }, makeResponse(20));
    await page.waitForFunction(() =>
      document.querySelector("#research-atlas-detail .research-atlas-detail-title")?.textContent === "Moral freedom and autonomy after Kant 2"
    );
    assert.equal(await page.locator("#research-view-atlas").getAttribute("aria-selected"), "true");
    await page.evaluate(() => document.body.classList.add("author-view"));
    await page.waitForTimeout(30);
    assert.equal(
      await page.locator("#research-view-results").getAttribute("aria-selected"),
      "true"
    );
    await page.evaluate(() => document.body.classList.remove("author-view"));

    await page.screenshot({
      path: "artifacts/research-atlas-ra9/" + name + ".png",
      fullPage: true,
      animations: "disabled"
    });

    await context.close();
    process.stdout.write("RA9 main Atlas PASS: " + name + "\n");
  }
} finally {
  await browser.close();
}
