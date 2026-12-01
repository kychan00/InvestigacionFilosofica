import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = process.env.MOBILE_UI_BASE_URL || "http://127.0.0.1:4173/";
const browser = await chromium.launch({
  headless: true,
  args: ["--no-sandbox"]
});

await mkdir("artifacts/mobile-ui", { recursive: true });

async function prepareFixture(page) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() =>
    [...document.styleSheets].some(sheet =>
      sheet.href?.includes("mobile-layout.css") &&
      sheet.cssRules.length > 0
    )
  );

  // Match production: account-menu.js loads these bookmark styles at runtime.
  await page.addStyleTag({ url: new URL("css/account.css", BASE).href });

  await page.evaluate(() => {
    const workspace = document.querySelector("#research-workspace");
    const filters = document.querySelector("#filters");
    const stats = document.querySelector("#stats");
    const results = document.querySelector("#results");
    workspace.classList.remove("hidden");
    filters.classList.remove("hidden");
    stats.classList.remove("hidden");

    filters.innerHTML = [
      '<h2>Filtros</h2><div class="filter-grid">',
      '<label>Año desde<input type="number" placeholder="1900"></label>',
      '<label>Año hasta<input type="number" placeholder="2026"></label>',
      '<label>Idioma<select><option>Español</option></select></label>',
      '<label>Tipo<select><option>Artículo académico</option></select></label>',
      '</div>'
    ].join("");

    stats.innerHTML = [
      '<div class="stat-grid">',
      '<div class="stat"><strong>451823</strong> documentos</div>',
      '<div class="stat"><strong>20</strong> resultados</div>',
      '<div class="stat"><strong>4</strong> fuentes</div>',
      '<div class="stat"><strong>96</strong> precisión</div>',
      '</div>'
    ].join("");

    results.innerHTML = [
      '<article class="result-card">',
      '<div class="result-visual" aria-hidden="true">',
      '<span class="result-rank">01</span>',
      '<span class="result-initial">Φ</span>',
      '</div>',
      '<div class="result-content">',
      '<div class="result-title-row">',
      '<span class="relevance-pill">P1</span>',
      '<h2>La genealogía del problema ontológico y la racionalidad crítica contemporánea</h2>',
      '</div>',
      '<p class="meta">Autor de ejemplo · 2026 · Revista académica</p>',
      '<p class="result-abstract">Una investigación filosófica para comprobar el texto de los resultados sin cortes horizontales.</p>',
      '<div class="provider-row"><span class="provider">Crossref</span>',
      '<span class="provider">OpenAlex Philosophy</span></div>',
      '<div class="result-links">',
      '<button class="record-open">Ver ficha</button>',
      '<button class="institutional-card-link">Biblioteca Virtual UdeG ↗</button>',
      '<a class="result-secondary-link result-open-link result-access-green" href="#results">Abrir</a>',
      '<a class="result-secondary-link result-doi-link" href="#results">DOI</a>',
      '</div>',
      '</div>',
      '<div class="score-panel"><div class="score">87</div><span>Relevancia</span></div>',
      '</article>'
    ].join("");

    const first = results.querySelector(".result-card");
    // Reproduce the logged-in search card in the iPhone screenshot.
    first.insertAdjacentHTML("afterbegin",
      '<button type="button" class="research-save-button research-save-icon" ' +
      'data-save-icon data-save-work-id="test-hegel" ' +
      'aria-label="Guardar obra en mi biblioteca">' +
      '<svg viewBox="0 0 24 24" aria-hidden="true"><path ' +
      'd="M7 4.75V21l5-3.35L17 21V4.75Z"></path></svg></button>'
    );
    first.querySelector(".result-rank").textContent = "1";
    first.querySelector(".result-initial").textContent = "G";
    first.querySelector(".relevance-pill").textContent = "Autor";
    first.querySelector("h2").textContent =
      "Hegel's Preface to the Phenomenology of Spirit";
    first.querySelector(".meta").textContent =
      "Georg Wilhelm Friedrich Hegel · 2021";
    first.querySelector(".provider-row").innerHTML =
      '<span class="provider">OpenAlex Philosophy</span>' +
      '<span class="provider">English</span>';
    first.querySelector(".result-abstract").remove();
    first.querySelector(".institutional-card-link").remove();
    first.querySelector(".result-doi-link").remove();
    first.querySelector(".score").textContent = "100";
    first.querySelector(".score-panel > span").textContent = "Autoría";
    first.querySelector(".score-panel").insertAdjacentHTML(
      "beforeend", '<div class="score-meter"><i style="width:100%"></i></div>'
    );
    first.querySelector(".result-links").insertAdjacentHTML(
      "afterend",
      '<p class="explain">Autoría directa confirmada en el corpus · identidad normalizada</p>' +
      '<details class="explanation"><summary>¿Por qué aparece este resultado?</summary>' +
      '<p>Autoría académica verificada.</p></details>'
    );
    const second = first.cloneNode(true);
    second.querySelector(".result-rank").textContent = "2";
    second.querySelector("h2").textContent =
      "Hegel's Doctrine of Formal Logic: Being a Translation of the First, Section of the Science of Logic";
    second.querySelector(".result-links").insertAdjacentHTML(
      "beforeend",
      '<button class="institutional-card-link">Biblioteca Virtual UdeG ↗</button>' +
      '<a class="result-secondary-link result-doi-link" href="#results">DOI</a>' +
      '<button type="button" class="result-secondary-link result-atlas-link">Ver en atlas</button>' +
      '<a class="result-secondary-link result-dialnet-link dialnet-brand-link" href="#results">Buscar en Dialnet ↗</a>'
    );
    results.append(second);
    results.insertAdjacentHTML(
      "afterbegin",
      '<div class="fetch-more-wrap"><button class="fetch-more">Cargar más resultados</button>' +
      '<span>Buscar la siguiente página en OpenAlex y Crossref</span></div>'
    );
  });
}

function rectOf(element) {
  if (!element) return null;
  const rect = element.getBoundingClientRect();
  return {
    left: rect.left,
    right: rect.right,
    top: rect.top,
    bottom: rect.bottom,
    width: rect.width,
    height: rect.height
  };
}

try {
  for (const width of [320, 375, 390, 620, 768]) {
    const page = await browser.newPage({
      viewport: { width, height: 812 },
      deviceScaleFactor: 1,
      isMobile: true,
      hasTouch: true
    });

    await page.route("**/*", route =>
      route.request().url().startsWith(BASE)
        ? route.continue()
        : route.abort()
    );
    await prepareFixture(page);

    // The search panel enters from translateX(36px); measure after it settles.
    await page.waitForTimeout(1000);

    await page.screenshot({
      path: "artifacts/mobile-ui/search-" + width + ".png",
      fullPage: true,
      animations: "disabled"
    });

    const values = await page.evaluate(() => {
      const rect = element => {
        const box = element.getBoundingClientRect();
        return {
          left: box.left,
          right: box.right,
          width: box.width,
          height: box.height,
          top: box.top,
          bottom: box.bottom
        };
      };

      const find = selector => rect(document.querySelector(selector));
      return {
        viewport: innerWidth,
        scrollWidth: document.documentElement.scrollWidth,
        panel: find(".search-panel"),
        input: find("#search-input"),
        select: find("#search-depth"),
        submit: find(".search-form button"),
        workspace: find("#research-workspace"),
        title: find(".result-card h2"),
        result: find(".result-card"),
        recordButton: find(".record-open"),
        resultTile: find(".result-card .result-visual"),
        saveButton: find(".result-card > .research-save-button"),
        resultContent: find(".result-card .result-content"),
        score: find(".result-card .score-panel"),
        scoreNumber: find(".result-card .score-panel .score"),
        openLink: find(".result-card .result-open-link"),
        fetchMoreButton: find(".fetch-more"),
        fetchMorePanel: find(".fetch-more-wrap"),
        rankVisualDisplay:
          getComputedStyle(document.querySelector(".result-card .result-visual")).display,
        primaryBackground:
          getComputedStyle(document.querySelector(".record-open")).backgroundColor,
        secondaryBackground:
          getComputedStyle(document.querySelector(".result-open-link")).backgroundColor,
        doiBackground:
          getComputedStyle(document.querySelector(".result-card:nth-of-type(2) .result-doi-link")).backgroundColor,
        dialnetBackground: getComputedStyle(document.querySelector(".dialnet-brand-link")).backgroundColor,
        allActions: [...document.querySelectorAll(".result-card .result-links > *")].map(el => ({
          label: el.textContent.trim(),
          institutional: el.classList.contains("institutional-card-link"),
          display: getComputedStyle(el).display,
          visibility: getComputedStyle(el).visibility,
          rect: rect(el),
          card: rect(el.closest(".result-card"))
        })),
        cardBackground:
          getComputedStyle(document.querySelector(".result-card")).backgroundColor,
        cardBorderLeft:
          getComputedStyle(document.querySelector(".result-card")).borderLeftColor,
        cardBorderRadius:
          getComputedStyle(document.querySelector(".result-card")).borderTopLeftRadius,
        recordBorderRadius:
          getComputedStyle(document.querySelector(".record-open")).borderTopLeftRadius,
        openBorderRadius:
          getComputedStyle(document.querySelector(".result-open-link")).borderTopLeftRadius,
        openShadow:
          getComputedStyle(document.querySelector(".result-open-link")).boxShadow,
        resultTitleFont:
          getComputedStyle(document.querySelector(".result-card h2")).fontFamily,
        doiButton: find(".result-card:nth-of-type(2) .result-doi-link"),
        resultGridColumns:
          getComputedStyle(document.querySelector(".result-card")).gridTemplateColumns,
        nav: [
          document.querySelector(".site-menu-toggle"),
          ...document.querySelectorAll(
            ".site-menu-links > .site-menu-link, " +
            ".site-menu-links > .site-menu-branch > .site-menu-branch-toggle"
          )
        ].filter(Boolean).map(rect),
        filtersColumnCount:
          getComputedStyle(document.querySelector(".filter-grid"))
            .gridTemplateColumns.split(" ").length
      };
    });

    assert.ok(
      values.scrollWidth <= values.viewport + 2,
      "Document overflows at " + width + "px: " + JSON.stringify(values)
    );
    for (const key of ["panel", "input", "select", "submit", "workspace", "result", "title"]) {
      assert.ok(
        values[key].left >= -2 && values[key].right <= values.viewport + 2,
        key + " is clipped at " + width + "px: " + JSON.stringify(values[key])
      );
    }

    assert.ok(values.select.height >= 44, "Search depth must remain visible and tappable");
    assert.ok(values.submit.height >= 44, "Submit tap target too small");
    assert.ok(values.recordButton.height >= 44, "Result tap target too small");
    assert.ok(
      values.resultTile.height <= 44 && values.resultTile.width <= 44,
      "Result rank tile must be compact, not a full-height left rail: " +
        JSON.stringify(values.resultTile)
    );
    assert.ok(values.rankVisualDisplay !== "none", "Rank tile must remain visible");
    assert.ok(values.saveButton.height >= 44 && values.saveButton.width >= 44,
      "Bookmark needs a 44px tap target on mobile: " + JSON.stringify(values.saveButton));
    assert.ok(
      values.saveButton.right <= values.resultTile.left - 8,
      "Bookmark overlaps the result number at " + width + "px: " +
        JSON.stringify({ bookmark: values.saveButton, number: values.resultTile })
    );
    assert.ok(
      values.saveButton.left >= values.result.left &&
        values.resultTile.right <= values.result.right,
      "Bookmark and rank must remain inside the result card"
    );
    assert.ok(
      values.score.top >= values.resultContent.bottom - 2 &&
        values.score.right <= values.result.right + 2,
      "Result score must sit beneath content, inside the card: " +
        JSON.stringify({
          viewport: width,
          result: values.result,
          content: values.resultContent,
          score: values.score
        })
    );
    assert.ok(
      values.resultGridColumns.split(" ").length === 1,
      "Mobile result cards should use one text column"
    );
    assert.ok(values.openLink.height >= 44, "Secondary action too small");
    assert.ok(
      Math.abs(values.openLink.left - values.recordButton.left) <= 2 &&
        Math.abs(values.openLink.right - values.recordButton.right) <= 2,
      "Two-action cards should use equal full-width buttons"
    );
    assert.notEqual(
      values.primaryBackground,
      values.secondaryBackground,
      "Primary and secondary actions need distinct visual hierarchy"
    );
    assert.deepEqual(
      [values.primaryBackground, values.secondaryBackground, values.doiBackground],
      ["rgb(15, 98, 254)", "rgb(50, 104, 78)", "rgb(255, 255, 255)"],
      "Result actions must use blue, forest green and white"
    );
    assert.equal(values.cardBackground, "rgb(244, 244, 244)", "Card must use neutral surface");
    assert.equal(values.dialnetBackground, "rgb(150, 61, 71)", "Dialnet must retain burgundy");
    // Institutional access is intentionally hidden on result cards by redesign.css;
    // its existing entry point is the bibliographic record. All other actions must
    // actually be visible and have usable geometry, not merely exist in the DOM.
    assert.equal(values.allActions.length, 8, "Fixture must exercise all eight actions");
    for (const action of values.allActions) {
      const {rect, card, label, institutional, display, visibility} = action;
      if (institutional) {
        assert.equal(display, "none", "Preserve existing institutional-card visibility policy");
        continue;
      }
      assert.notEqual(display, "none", label + " unexpectedly hidden");
      assert.equal(visibility, "visible", label + " unexpectedly invisible");
      assert.ok(rect.width >= 44 && rect.height >= 44 &&
        rect.left >= card.left - 1 && rect.right <= card.right + 1 &&
        rect.top >= card.top - 1 && rect.bottom <= card.bottom + 1,
        width + "px · action must fit: " + JSON.stringify(action));
    }
    assert.equal(values.cardBorderLeft, "rgb(15, 98, 254)", "Card accent should use the single blue token");
    for (const [name, radius] of [
      ["Card", values.cardBorderRadius],
      ["Primary action", values.recordBorderRadius],
      ["Open action", values.openBorderRadius]
    ]) {
      assert.ok(parseFloat(radius) >= 6 && parseFloat(radius) <= 12, name + " must use restrained rounded corners");
    }
    assert.equal(values.openShadow, "none", "Legacy green button shadow must be removed");
    assert.match(values.resultTitleFont, /Georgia|Times New Roman/, "Card title uses editorial serif typography");
    assert.ok(
      values.doiButton.height >= 44 &&
        values.doiButton.left >= values.result.left &&
        values.doiButton.right <= values.result.right,
      "DOI secondary action must be visible and usable within the card"
    );
    assert.ok(
      values.fetchMorePanel.width <= values.workspace.width + 2 &&
      values.fetchMoreButton.height >= 44,
      "Pagination panel and its button must remain usable"
    );
    if (width <= 620) {
      assert.ok(
        Math.abs(values.input.left - values.select.left) < 2 &&
        Math.abs(values.select.left - values.submit.left) < 2,
        "Search controls must stack on phones"
      );
      assert.ok(values.nav.length >= 2 && values.nav.every(link => link.height >= 44), "Mobile navigation targets must remain tappable");

      if (width === 390) {
        await page.locator(".site-menu-toggle").click();

        const topLevelLabels = await page.locator(
          ".site-menu-links > .site-menu-link .site-menu-link-copy > strong, " +
          ".site-menu-links > .site-menu-branch > .site-menu-branch-toggle .site-menu-link-copy > strong"
        ).allTextContents();

        assert.deepEqual(
          topLevelLabels,
          ["Investigación", "Tesis", "Filósofos latinoamericanos", "Artículos", "Acerca de", "Apoyar el proyecto"],
          "Primary navigation must expose the six production sections, including voluntary support"
        );
        assert.ok(!topLevelLabels.includes("Resultados"), "Resultados must not remain top-level");
        assert.ok(!topLevelLabels.includes("Fuentes"), "Fuentes must not remain top-level");
        assert.ok(!topLevelLabels.includes("Atlas"), "Atlas must not remain top-level");

        const supportLink = page.locator(".site-menu-links > .site-menu-support");
        assert.equal(await supportLink.count(), 1, "Support must be a single top-level item");
        assert.equal(
          await supportLink.getAttribute("href"),
          new URL("apoyar.html?origen=menu", BASE).href,
          "Support must navigate to the internal information page and preserve attribution"
        );
        assert.equal(await supportLink.getAttribute("data-support-event"), "entry_click");
        assert.equal(await supportLink.getAttribute("data-support-source"), "menu");

        const thesisToggle = page.locator(
          ".site-menu-links > .site-menu-branch > .site-menu-branch-toggle"
        ).filter({ hasText: "Tesis" });
        await thesisToggle.click();

        const thesisBranch = thesisToggle.locator("..");
        const thesisChildren = await thesisBranch.locator(
          ":scope > .site-menu-children > .site-menu-link .site-menu-link-copy > strong"
        ).allTextContents();

        assert.deepEqual(
          thesisChildren,
          ["Archivo de tesis", "Atlas de tesis"],
          "Tesis must contain the archive and Atlas de tesis as sub-navigation"
        );

        await page.locator(".site-menu-close").click();
      }
    } else {
      assert.ok(
        Math.abs(values.select.top - values.submit.top) < 2,
        "Tablet select and submit should share one row"
      );
    }

    if (width <= 359) {
      assert.equal(values.filtersColumnCount, 1);
    }

    if (width === 375) {
      await page.evaluate(() => {
        document.body.classList.add("author-view");
        document.querySelector(".workspace-main").innerHTML = [
          '<section class="author-page">',
          '<div class="author-page-hero"><div>',
          '<h1>Georg Wilhelm Friedrich Hegel</h1>',
          '<p class="author-page-biography">Archivo de obras y metadatos.</p>',
          '</div></div>',
          '<div class="author-page-metrics">',
          '<div><strong>260</strong><span>Obras</span></div>',
          '<div><strong>140</strong><span>Artículos</span></div>',
          '</div></section>'
        ].join("");
      });
      const author = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        viewport: innerWidth,
        heroRight: document.querySelector(".author-page-hero").getBoundingClientRect().right
      }));
      assert.ok(
        author.scrollWidth <= author.viewport + 2 &&
        author.heroRight <= author.viewport + 2,
        "Author page overflows in mobile view"
      );
      await page.screenshot({
        path: "artifacts/mobile-ui/author-375.png",
        fullPage: true,
        animations: "disabled"
      });
    }

    await page.close();
    process.stdout.write("mobile layout OK: " + width + "px\n");
  }

  const desktop = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await desktop.route("**/*", route =>
    route.request().url().startsWith(BASE)
      ? route.continue()
      : route.abort()
  );
  await prepareFixture(desktop);
  const desktopValues = await desktop.evaluate(() => ({
    mobileStylesMatched:
      [...document.styleSheets]
        .filter(sheet => sheet.href?.includes("mobile-layout.css"))
        .flatMap(sheet => [...sheet.cssRules])
        .filter(rule => rule.conditionText && matchMedia(rule.conditionText).matches)
        .length,
    columns: getComputedStyle(document.querySelector(".hero-shell")).gridTemplateColumns
  }));
  assert.equal(desktopValues.mobileStylesMatched, 0, "Desktop must not match mobile overrides");
  assert.ok(desktopValues.columns.split(" ").length >= 12, "Desktop grid must stay intact");
  await desktop.close();
  process.stdout.write("desktop layout isolation OK: 1280px\n");
} finally {
  await browser.close();
}
