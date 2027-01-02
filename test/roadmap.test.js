const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const ROADMAP_JS_PATH = path.resolve(__dirname, "..", "content", "js", "roadmap.js");
const ROADMAP_TEMPLATE_PATH = path.resolve(
  __dirname,
  "..",
  "content",
  "project",
  "roadmap",
  "index.html.haml"
);
const ROADMAP_YML_PATH = path.resolve(
  __dirname,
  "..",
  "content",
  "_data",
  "roadmap",
  "roadmap.yml"
);

const ROADMAP_JS_SOURCE = fs.readFileSync(ROADMAP_JS_PATH, "utf8");
const ROADMAP_TEMPLATE_SOURCE = fs.readFileSync(ROADMAP_TEMPLATE_PATH, "utf8");

function loadRoadmapLabels() {
  const yml = fs.readFileSync(ROADMAP_YML_PATH, "utf8");
  const lines = yml.split(/\r?\n/);
  const labels = [];
  let inLabels = false;
  let current = null;
  for (const line of lines) {
    if (line.trim() === "labels:") {
      inLabels = true;
      continue;
    }
    if (inLabels) {
      if (/^[a-zA-Z]/.test(line)) {
        break;
      }
      const nameMatch = line.match(/^-\s*name:\s*(\S+)\s*$/);
      if (nameMatch) {
        current = { name: nameMatch[1], displayName: "" };
        labels.push(current);
        continue;
      }
      const displayMatch = line.match(/^\s+displayName:\s*(.+?)\s*$/);
      if (displayMatch && current) {
        current.displayName = displayMatch[1].replace(/^["']|["']$/g, "");
      }
    }
  }
  return labels;
}

const CANONICAL_LABEL_ENTRIES = loadRoadmapLabels();
const CANONICAL_LABELS = CANONICAL_LABEL_ENTRIES.map((label) => label.name);

function createClassList(classes) {
  const set = new Set(classes);
  return {
    contains(cls) {
      return set.has(cls);
    },
  };
}

function createRoadmapHarness(initialUrl, options = {}) {
  const readyState = options.readyState || "complete";
  const hasReplaceState = options.hasReplaceState !== false;

  let currentUrl = new URL(initialUrl);
  const replaceStateCalls = [];
  const windowListeners = new Map();
  const documentListeners = new Map();
  const tooltipElements = options.tooltipElements || [];
  const initializedTooltips = [];

  const selectors = (options.labels || CANONICAL_LABELS).map((label) => ({
    id: `initiative-label-${label}`,
    checked: Boolean(options.prechecked && options.prechecked.includes(label)),
  }));

  const categories = (
    options.categories || [
      {
        name: "Platform",
        initiatives: [
          { name: "Infra Item", labels: ["infrastructure"] },
          { name: "Feature Item", labels: ["feature"] },
        ],
      },
      {
        name: "Security & Governance",
        initiatives: [
          { name: "Security Item", labels: ["security"] },
          { name: "Both Item", labels: ["infrastructure", "security"] },
        ],
      },
      {
        name: "Docs",
        initiatives: [{ name: "Docs Item", labels: ["documentation"] }],
      },
    ]
  ).map((category) => {
    const header = { name: category.name, style: { display: "" } };
    const initiatives = category.initiatives.map((item) => ({
      name: item.name,
      style: { display: "" },
      classList: createClassList([
        "status",
        "initiative",
        ...item.labels.map((label) => `initiative-label-${label}`),
      ]),
    }));
    const row = {
      name: category.name,
      getElementsByClassName(className) {
        return className === "initiative" ? initiatives : [];
      },
    };
    return { header, row, initiatives };
  });

  const document = {
    readyState,
    getElementsByClassName(className) {
      if (className === "initiative-selector") return selectors;
      if (className === "status-category") return categories.map((c) => c.header);
      if (className === "category-initiatives") return categories.map((c) => c.row);
      return [];
    },
    querySelectorAll(query) {
      if (query === '[data-bs-toggle="tooltip"]') return tooltipElements;
      return [];
    },
    addEventListener(event, handler) {
      if (!documentListeners.has(event)) {
        documentListeners.set(event, []);
      }
      documentListeners.get(event).push(handler);
    },
  };

  const history = {
    state: { sentinel: "keep-me" },
  };
  if (hasReplaceState) {
    history.replaceState = function (state, title, url) {
      if (options.throwOnReplaceState) {
        throw new Error("SecurityError: restricted origin");
      }
      replaceStateCalls.push({ state, title, url });
      currentUrl = new URL(url, currentUrl.href);
    };
  }

  const location = {
    get href() {
      return currentUrl.href;
    },
    get pathname() {
      return currentUrl.pathname;
    },
    get search() {
      return currentUrl.search;
    },
    get hash() {
      return currentUrl.hash;
    },
  };

  const window = {
    location,
    history,
    document,
    bootstrap: {
      Tooltip: function (el) {
        initializedTooltips.push(el);
        this.el = el;
      },
    },
    URL,
    URLSearchParams,
    console,
    addEventListener(event, handler) {
      if (!windowListeners.has(event)) {
        windowListeners.set(event, []);
      }
      windowListeners.get(event).push(handler);
    },
  };
  window.window = window;

  vm.createContext(window);
  vm.runInContext(ROADMAP_JS_SOURCE, window, { filename: ROADMAP_JS_PATH });

  return {
    context: window,
    selectors,
    categories,
    replaceStateCalls,
    initializedTooltips,
    windowListeners,
    documentListeners,
    getUrl() {
      return currentUrl.pathname + currentUrl.search + currentUrl.hash;
    },
    getCheckedLabels() {
      return selectors
        .filter((s) => s.checked)
        .map((s) => s.id.replace("initiative-label-", ""));
    },
    setCheckedLabels(labels) {
      const target = new Set(labels);
      for (const selector of selectors) {
        selector.checked = target.has(selector.id.replace("initiative-label-", ""));
      }
    },
    getVisibleInitiatives() {
      return categories.flatMap((c) =>
        c.initiatives.filter((i) => i.style.display !== "none").map((i) => i.name)
      );
    },
    getVisibleCategories() {
      return categories.filter((c) => c.header.style.display !== "none").map((c) => c.header.name);
    },
    dispatchDocumentEvent(event) {
      for (const handler of documentListeners.get(event) || []) {
        handler();
      }
    },
    dispatchWindowEvent(event) {
      for (const handler of windowListeners.get(event) || []) {
        handler();
      }
    },
    navigateAndPopState(nextUrl) {
      currentUrl = new URL(nextUrl, currentUrl.href);
      this.dispatchWindowEvent("popstate");
    },
  };
}

test("loads canonical roadmap labels from roadmap.yml", () => {
  assert.ok(CANONICAL_LABELS.includes("infrastructure"));
  assert.ok(CANONICAL_LABELS.includes("security"));
  assert.ok(CANONICAL_LABELS.length >= 2);
});

test("single valid filter: ?filter=infrastructure", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=infrastructure");
  assert.deepEqual(h.getCheckedLabels(), ["infrastructure"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Infra Item", "Both Item"]);
  assert.deepEqual(h.getVisibleCategories(), ["Platform", "Security & Governance"]);
  assert.equal(h.replaceStateCalls.length, 0);
});

test("single valid filter: ?filter=security", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=security");
  assert.deepEqual(h.getCheckedLabels(), ["security"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Security Item", "Both Item"]);
  assert.deepEqual(h.getVisibleCategories(), ["Security & Governance"]);
  assert.equal(h.replaceStateCalls.length, 0);
});

test("multiple valid filters: ?filter=infrastructure,security", () => {
  const h = createRoadmapHarness(
    "https://www.jenkins.io/project/roadmap/?filter=infrastructure,security"
  );
  assert.deepEqual(h.getCheckedLabels(), ["infrastructure", "security"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Infra Item", "Security Item", "Both Item"]);
  assert.deepEqual(h.getVisibleCategories(), ["Platform", "Security & Governance"]);
});

test("supports repeated filter query parameters", () => {
  const h = createRoadmapHarness(
    "https://www.jenkins.io/project/roadmap/?filter=infrastructure&filter=security"
  );
  assert.deepEqual(h.getCheckedLabels(), ["infrastructure", "security"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Infra Item", "Security Item", "Both Item"]);
});

test("no query parameter preserves default behavior without mutating URL or prechecked state", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/", {
    prechecked: ["feature"],
  });
  assert.deepEqual(h.getCheckedLabels(), ["feature"]);
  assert.equal(h.replaceStateCalls.length, 0);
  assert.equal(h.getUrl(), "/project/roadmap/");
});

test("empty filter parameter shows all initiatives safely", () => {
  for (const query of ["?filter=", "?filter=,,,", "?filter=%20"]) {
    const h = createRoadmapHarness(`https://www.jenkins.io/project/roadmap/${query}`);
    assert.deepEqual(h.getCheckedLabels(), []);
    assert.deepEqual(h.getVisibleInitiatives(), [
      "Infra Item",
      "Feature Item",
      "Security Item",
      "Both Item",
      "Docs Item",
    ]);
    assert.deepEqual(h.getVisibleCategories(), ["Platform", "Security & Governance", "Docs"]);
  }
});

test("unknown filter is ignored safely without breaking rendering", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=unknown");
  assert.deepEqual(h.getCheckedLabels(), []);
  assert.deepEqual(h.getVisibleInitiatives(), [
    "Infra Item",
    "Feature Item",
    "Security Item",
    "Both Item",
    "Docs Item",
  ]);
  assert.deepEqual(h.getVisibleCategories(), ["Platform", "Security & Governance", "Docs"]);
});

test("mixture of valid and invalid filters selects only valid ones", () => {
  const h = createRoadmapHarness(
    "https://www.jenkins.io/project/roadmap/?filter=unknown,infrastructure,invalid,security"
  );
  assert.deepEqual(h.getCheckedLabels(), ["infrastructure", "security"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Infra Item", "Security Item", "Both Item"]);
});

test("duplicate values, whitespace, and uppercase letters are normalized", () => {
  const h = createRoadmapHarness(
    "https://www.jenkins.io/project/roadmap/?filter=%20Infrastructure%20,%20SECURITY%20,infrastructure,security"
  );
  assert.deepEqual(h.getCheckedLabels(), ["infrastructure", "security"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Infra Item", "Security Item", "Both Item"]);
});

test("UI interaction updates URL with readable commas and preserves unrelated params and hash", () => {
  const h = createRoadmapHarness(
    "https://www.jenkins.io/project/roadmap/?foo=bar&tag=a&tag=b&encoded=1%2C2#references"
  );

  h.setCheckedLabels(["security", "infrastructure"]);
  h.context.filterRoadmap();

  assert.equal(h.replaceStateCalls.length, 1);
  assert.deepEqual(h.replaceStateCalls[0].state, { sentinel: "keep-me" });
  assert.equal(
    h.getUrl(),
    "/project/roadmap/?foo=bar&tag=a&tag=b&encoded=1%2C2&filter=infrastructure,security#references"
  );
});

test("switching categories and clearing all filters keeps UI and URL consistent", () => {
  const h = createRoadmapHarness(
    "https://www.jenkins.io/project/roadmap/?filter=infrastructure&utm=test#refs"
  );

  h.setCheckedLabels(["documentation"]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/?utm=test&filter=documentation#refs");
  assert.deepEqual(h.getVisibleInitiatives(), ["Docs Item"]);
  assert.deepEqual(h.getVisibleCategories(), ["Docs"]);

  h.setCheckedLabels([]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/?utm=test#refs");
  assert.deepEqual(h.getVisibleCategories(), ["Platform", "Security & Governance", "Docs"]);
});

test("clearing last filter with no other params removes query string cleanly", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=security");
  h.setCheckedLabels([]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/");
});

test("user interaction after invalid initial URL replaces invalid filter with valid state", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=unknown");
  h.setCheckedLabels(["security"]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/?filter=security");
});

test("redundant filterRoadmap call does not emit duplicate replaceState", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=security");
  h.context.filterRoadmap();
  assert.equal(h.replaceStateCalls.length, 0);
});

test("popstate synchronizes UI with browser back/forward navigation without mutating history", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=infrastructure");
  assert.deepEqual(h.getCheckedLabels(), ["infrastructure"]);

  h.navigateAndPopState("https://www.jenkins.io/project/roadmap/?filter=security");
  assert.deepEqual(h.getCheckedLabels(), ["security"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Security Item", "Both Item"]);
  assert.equal(h.replaceStateCalls.length, 0);

  h.navigateAndPopState("https://www.jenkins.io/project/roadmap/");
  assert.deepEqual(h.getCheckedLabels(), []);
  assert.deepEqual(h.getVisibleCategories(), ["Platform", "Security & Governance", "Docs"]);
  assert.equal(h.replaceStateCalls.length, 0);
});

test("defers initialization until DOMContentLoaded when script runs while loading", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=security", {
    readyState: "loading",
  });
  assert.deepEqual(h.getCheckedLabels(), []);

  h.dispatchDocumentEvent("DOMContentLoaded");
  assert.deepEqual(h.getCheckedLabels(), ["security"]);
  assert.deepEqual(h.getVisibleInitiatives(), ["Security Item", "Both Item"]);
});

test("works safely when history.replaceState is unavailable", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=infrastructure", {
    hasReplaceState: false,
  });
  h.setCheckedLabels(["security"]);
  h.context.filterRoadmap();
  assert.deepEqual(h.getVisibleInitiatives(), ["Security Item", "Both Item"]);
});

test("initializes Bootstrap tooltips on window load", () => {
  const elA = { id: "a" };
  const elB = { id: "b" };
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/", {
    tooltipElements: [elA, elB],
  });
  assert.equal(h.initializedTooltips.length, 0);
  h.dispatchWindowEvent("load");
  assert.deepEqual(h.initializedTooltips, [elA, elB]);
});

test("exposes only filterRoadmap on window and registers listeners once", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/", {
    readyState: "loading",
  });
  assert.equal(typeof h.context.filterRoadmap, "function");
  assert.equal(h.context.FILTER_PARAM, undefined);
  assert.equal(h.context.parseFiltersFromSearch, undefined);
  assert.equal(h.context.buildUpdatedUrl, undefined);
  assert.equal((h.documentListeners.get("DOMContentLoaded") || []).length, 1);
  assert.equal((h.windowListeners.get("popstate") || []).length, 1);
  assert.equal((h.windowListeners.get("load") || []).length, 1);
});

test("handles interactive readyState immediately without waiting for DOMContentLoaded", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/?filter=security", {
    readyState: "interactive",
  });
  assert.deepEqual(h.getCheckedLabels(), ["security"]);
  assert.equal((h.documentListeners.get("DOMContentLoaded") || []).length, 0);
});

test("incremental multi-select toggling and hash popstate keep URL and UI synchronized", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/");

  h.setCheckedLabels(["infrastructure"]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/?filter=infrastructure");

  h.setCheckedLabels(["infrastructure", "security"]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/?filter=infrastructure,security");

  h.navigateAndPopState(
    "https://www.jenkins.io/project/roadmap/?filter=infrastructure,security#references"
  );
  assert.deepEqual(h.getCheckedLabels(), ["infrastructure", "security"]);
  assert.equal(h.replaceStateCalls.length, 2);

  h.setCheckedLabels(["security"]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/?filter=security#references");
});

test("filterRoadmap(false) skips URL sync while normal and event calls sync URL", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/");
  h.setCheckedLabels(["security"]);
  h.context.filterRoadmap(false);
  assert.deepEqual(h.getVisibleInitiatives(), ["Security Item", "Both Item"]);
  assert.equal(h.replaceStateCalls.length, 0);

  h.context.filterRoadmap({ type: "click" });
  assert.equal(h.getUrl(), "/project/roadmap/?filter=security");
  assert.equal(h.replaceStateCalls.length, 1);
});

test("preserves unrelated query parameters including encoded spaces and valueless keys", () => {
  const h = createRoadmapHarness(
    "https://www.jenkins.io/project/roadmap/?q=hello+world&debug&filter=infrastructure#top"
  );
  h.setCheckedLabels(["security"]);
  h.context.filterRoadmap();
  assert.equal(h.getUrl(), "/project/roadmap/?q=hello%20world&debug=&filter=security#top");
});

test("handles SecurityError thrown by history.replaceState without breaking filtering", () => {
  const h = createRoadmapHarness("https://www.jenkins.io/project/roadmap/", {
    throwOnReplaceState: true,
  });
  h.setCheckedLabels(["security"]);
  assert.doesNotThrow(() => h.context.filterRoadmap());
  assert.deepEqual(h.getVisibleInitiatives(), ["Security Item", "Both Item"]);
});

test("roadmap template associates every filter checkbox with a matching label", () => {
  const lines = ROADMAP_TEMPLATE_SOURCE.split(/\r?\n/);
  const inputIndexes = lines
    .map((line, idx) => (line.trimStart().startsWith("%input") ? idx : -1))
    .filter((idx) => idx !== -1);

  assert.equal(inputIndexes.length, 1, "expected a single filter %input template line");
  const inputIdx = inputIndexes[0];
  const labelLine = lines[inputIdx - 1];
  const inputLine = lines[inputIdx];
  const textLine = lines[inputIdx + 1];

  const indentOf = (line) => line.length - line.trimStart().length;
  const labelIndent = indentOf(labelLine);
  const inputIndent = indentOf(inputLine);
  const textIndent = indentOf(textLine);

  assert.match(
    labelLine.trim(),
    /^%label\{:for\s*=>\s*"initiative-label-#\{label\.name\}"\}$/,
    "checkbox must be inside a %label matching initiative-label-#{label.name}"
  );
  assert.ok(inputIndent > labelIndent, "%input must be indented inside %label");
  assert.equal(
    textIndent,
    inputIndent,
    "displayName must be a sibling of %input inside %label, not a child of void %input"
  );
  assert.equal(textLine.trim(), "= label.displayName");
  assert.match(inputLine, /:type\s*=>\s*"checkbox"/);
  assert.match(inputLine, /:class\s*=>\s*"initiative-selector"/);
  assert.match(inputLine, /:id\s*=>\s*"initiative-label-#\{label\.name\}"/);
  assert.match(inputLine, /:onclick\s*=>\s*"filterRoadmap\(\)"/);
});

test("roadmap.yml defines unique label IDs and non-empty display names", () => {
  assert.ok(CANONICAL_LABEL_ENTRIES.length >= 8);
  const seenIds = new Set();
  for (const label of CANONICAL_LABEL_ENTRIES) {
    assert.ok(label.name.length > 0, "label name must be non-empty");
    assert.ok(label.displayName.length > 0, `label ${label.name} must have a displayName`);
    const id = `initiative-label-${label.name}`;
    assert.ok(!seenIds.has(id), `duplicate checkbox id: ${id}`);
    seenIds.add(id);
  }
});
