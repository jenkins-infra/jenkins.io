const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SCRIPT_PATH = path.resolve(__dirname, "..", "content", "js", "pipelinesteps.js");
const SCRIPT_SOURCE = fs.readFileSync(SCRIPT_PATH, "utf8");

function createClassList() {
  const classes = new Set();
  return {
    add(...names) {
      for (const name of names) classes.add(name);
    },
    remove(...names) {
      for (const name of names) classes.delete(name);
    },
    toggle(name, force) {
      if (force === undefined) {
        if (classes.has(name)) {
          classes.delete(name);
          return false;
        }
        classes.add(name);
        return true;
      }
      if (force) {
        classes.add(name);
        return true;
      }
      classes.delete(name);
      return false;
    },
    contains(name) {
      return classes.has(name);
    },
    toArray() {
      return [...classes];
    },
  };
}

function createFakeDocument(readyState = "complete") {
  const listeners = new Map();
  let activeElement = null;
  const focusCalls = [];

  const document = {
    readyState,
    body: null,
    get activeElement() {
      return activeElement;
    },
    set activeElement(el) {
      activeElement = el;
    },
    focusCalls,
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    dispatchEvent(type) {
      for (const handler of listeners.get(type) || []) {
        handler({ type });
      }
    },
    createElement(tagName) {
      return createElementNode(tagName, null);
    },
    createElementNS(namespaceURI, tagName) {
      return createElementNode(tagName, namespaceURI);
    },
    getElementById(id) {
      return findById(document.body, id);
    },
    querySelectorAll(selector) {
      if (selector !== "ul > b") {
        throw new Error(`Unsupported selector in test harness: ${selector}`);
      }
      const results = [];
      walk(document.body, (node) => {
        if (node.tagName === "B" && node.parentNode && node.parentNode.tagName === "UL") {
          results.push(node);
        }
      });
      return results;
    },
  };

  function isHidden(node) {
    let cur = node;
    while (cur) {
      if (cur.classList && cur.classList.contains("collapse")) {
        return true;
      }
      cur = cur.parentNode;
    }
    return false;
  }

  function createElementNode(tagName, namespaceURI) {
    const attrs = new Map();
    const nodeListeners = new Map();
    const childNodes = [];

    const el = {
      tagName: namespaceURI ? tagName : tagName.toUpperCase(),
      namespaceURI,
      parentNode: null,
      children: childNodes,
      classList: createClassList(),
      get id() {
        return attrs.get("id") || "";
      },
      set id(value) {
        attrs.set("id", String(value));
      },
      get className() {
        return el.classList.toArray().join(" ");
      },
      set className(value) {
        const names = String(value)
          .split(/\s+/)
          .filter(Boolean);
        el.classList = createClassList();
        el.classList.add(...names);
      },
      get type() {
        return attrs.get("type") || "";
      },
      set type(value) {
        attrs.set("type", String(value));
      },
      get firstChild() {
        return childNodes[0] || null;
      },
      get nextElementSibling() {
        if (!el.parentNode) return null;
        const idx = el.parentNode.children.indexOf(el);
        return idx >= 0 ? el.parentNode.children[idx + 1] || null : null;
      },
      get textContent() {
        if (el._ownText !== undefined && childNodes.length === 0) {
          return el._ownText;
        }
        return (el._ownText || "") + childNodes.map((c) => c.textContent).join("");
      },
      set textContent(value) {
        childNodes.length = 0;
        el._ownText = String(value);
      },
      setAttribute(name, value) {
        const str = String(value);
        if (name === "class") {
          el.className = str;
        }
        attrs.set(name, str);
      },
      getAttribute(name) {
        if (name === "class") return el.className;
        return attrs.has(name) ? attrs.get(name) : null;
      },
      hasAttribute(name) {
        return attrs.has(name);
      },
      appendChild(child) {
        if (child.parentNode) {
          const prevIdx = child.parentNode.children.indexOf(child);
          if (prevIdx >= 0) child.parentNode.children.splice(prevIdx, 1);
        }
        child.parentNode = el;
        childNodes.push(child);
        return child;
      },
      insertBefore(newNode, referenceNode) {
        if (newNode.parentNode) {
          const prevIdx = newNode.parentNode.children.indexOf(newNode);
          if (prevIdx >= 0) newNode.parentNode.children.splice(prevIdx, 1);
        }
        newNode.parentNode = el;
        if (!referenceNode) {
          childNodes.push(newNode);
        } else {
          const idx = childNodes.indexOf(referenceNode);
          if (idx >= 0) {
            childNodes.splice(idx, 0, newNode);
          } else {
            childNodes.push(newNode);
          }
        }
        return newNode;
      },
      addEventListener(type, handler) {
        if (!nodeListeners.has(type)) nodeListeners.set(type, []);
        nodeListeners.get(type).push(handler);
      },
      click() {
        for (const handler of nodeListeners.get("click") || []) {
          handler({ type: "click", target: el, currentTarget: el });
        }
        // Emulate browser behavior: if focused element becomes hidden, focus falls to body.
        if (activeElement && isHidden(activeElement)) {
          activeElement = document.body;
        }
      },
      pressKey(key) {
        if (el.tagName === "BUTTON" && (key === "Enter" || key === " ")) {
          el.focus();
          el.click();
        }
      },
      focus() {
        if (isHidden(el)) {
          return;
        }
        activeElement = el;
        focusCalls.push(el);
      },
      querySelector(selector) {
        if (selector === "a[href]") {
          let found = null;
          walk(el, (node) => {
            if (!found && node !== el && node.tagName === "A" && node.hasAttribute("href")) {
              found = node;
            }
          });
          return found;
        }
        if (selector === "svg") {
          let found = null;
          walk(el, (node) => {
            if (!found && node !== el && node.tagName.toLowerCase() === "svg") {
              found = node;
            }
          });
          return found;
        }
        if (selector === "button") {
          let found = null;
          walk(el, (node) => {
            if (!found && node !== el && node.tagName === "BUTTON") {
              found = node;
            }
          });
          return found;
        }
        throw new Error(`Unsupported querySelector in test harness: ${selector}`);
      },
    };
    return el;
  }

  function walk(node, visitor) {
    if (!node) return;
    visitor(node);
    for (const child of node.children || []) {
      walk(child, visitor);
    }
  }

  function findById(root, id) {
    let found = null;
    walk(root, (node) => {
      if (!found && node.id === id) {
        found = node;
      }
    });
    return found;
  }

  document.body = createElementNode("body", null);
  activeElement = document.body;
  return document;
}

function addNestedParameter(document, ul, name, description = "Parameter details") {
  const li = document.createElement("li");
  const code = document.createElement("code");
  code.textContent = name;
  const div = document.createElement("div");
  div.textContent = description;
  li.appendChild(code);
  li.appendChild(div);
  ul.appendChild(li);
  return li;
}

function addLinkOnlyParameter(document, ul, name, href) {
  const li = document.createElement("li");
  const span = document.createElement("span");
  const anchor = document.createElement("a");
  anchor.setAttribute("href", href);
  const code = document.createElement("code");
  code.textContent = name;
  anchor.appendChild(code);
  span.appendChild(anchor);
  li.appendChild(span);
  ul.appendChild(li);
  return { li, anchor };
}

function createNestedList(document, headingText = "Array / List of Nested Choice of Objects") {
  const ul = document.createElement("ul");
  const b = document.createElement("b");
  b.textContent = headingText;
  ul.appendChild(b);
  document.body.appendChild(ul);
  return ul;
}

function collectAll(root, predicate) {
  const out = [];
  (function walk(node) {
    if (!node) return;
    if (predicate(node)) out.push(node);
    for (const child of node.children || []) {
      walk(child);
    }
  })(root);
  return out;
}

function runScript(document) {
  const context = { document, console };
  vm.createContext(context);
  vm.runInContext(SCRIPT_SOURCE, context, { filename: SCRIPT_PATH });
  return context;
}

test("generates accessible button semantics and decorative SVGs for nested parameters", () => {
  const document = createFakeDocument();
  const ul = createNestedList(document);
  const detailLi = addNestedParameter(
    document,
    ul,
    "activeGitBranches",
    "Contains branch name and value"
  );

  runScript(document);

  const buttons = collectAll(document.body, (n) => n.tagName === "BUTTON");
  assert.equal(buttons.length, 2);

  const [plus, minus] = buttons;
  assert.equal(plus.type, "button");
  assert.equal(minus.type, "button");
  assert.equal(plus.getAttribute("class"), "app-button app-button--accordion");
  assert.equal(minus.getAttribute("class"), "app-button app-button--accordion");
  assert.equal(plus.getAttribute("aria-label"), "Expand activeGitBranches");
  assert.equal(minus.getAttribute("aria-label"), "Collapse activeGitBranches");
  assert.equal(plus.getAttribute("aria-expanded"), "false");
  assert.equal(minus.getAttribute("aria-expanded"), "false");
  assert.ok(plus.getAttribute("aria-label").includes("activeGitBranches"));
  assert.ok(!plus.getAttribute("aria-label").includes("Contains branch"));

  const controlsId = plus.getAttribute("aria-controls");
  assert.ok(controlsId);
  assert.equal(minus.getAttribute("aria-controls"), controlsId);
  assert.equal(document.getElementById(controlsId), detailLi);

  for (const btn of buttons) {
    const svg = btn.querySelector("svg");
    assert.ok(svg);
    assert.equal(svg.getAttribute("aria-hidden"), "true");
    assert.equal(svg.getAttribute("focusable"), "false");
  }
});

test("Enter expands and Space collapses while transferring focus and keeping aria-expanded accurate", () => {
  const document = createFakeDocument();
  const ul = createNestedList(document);
  const detailLi = addNestedParameter(document, ul, "activeGitBranches");

  runScript(document);

  const expanderLi = ul.children[1];
  const plus = expanderLi.querySelector("button");
  const minus = detailLi.querySelector("button");

  assert.equal(expanderLi.classList.contains("collapse"), false);
  assert.equal(detailLi.classList.contains("collapse"), true);

  plus.focus();
  assert.equal(document.activeElement, plus);

  plus.pressKey("Enter");
  assert.equal(expanderLi.classList.contains("collapse"), true);
  assert.equal(detailLi.classList.contains("collapse"), false);
  assert.equal(plus.getAttribute("aria-expanded"), "true");
  assert.equal(minus.getAttribute("aria-expanded"), "true");
  assert.equal(document.activeElement, minus);
  assert.notEqual(document.activeElement, document.body);

  minus.pressKey(" ");
  assert.equal(expanderLi.classList.contains("collapse"), false);
  assert.equal(detailLi.classList.contains("collapse"), true);
  assert.equal(plus.getAttribute("aria-expanded"), "false");
  assert.equal(minus.getAttribute("aria-expanded"), "false");
  assert.equal(document.activeElement, plus);
  assert.notEqual(document.activeElement, document.body);
});

test("does not steal focus when a toggle is clicked without holding focus", () => {
  const document = createFakeDocument();
  const ul = createNestedList(document);
  const otherControl = document.createElement("button");
  otherControl.id = "other";
  document.body.appendChild(otherControl);
  const detailLi = addNestedParameter(document, ul, "adminBoolean");

  runScript(document);

  const plus = ul.children[1].querySelector("button");
  const minus = detailLi.querySelector("button");

  otherControl.focus();
  assert.equal(document.activeElement, otherControl);

  plus.click();
  assert.equal(detailLi.classList.contains("collapse"), false);
  assert.equal(minus.getAttribute("aria-expanded"), "true");
  assert.equal(document.activeElement, otherControl);
});

test("multiple accordions operate independently and repeated parameter names get unique aria-controls IDs", () => {
  const document = createFakeDocument();
  const listA = createNestedList(document, "Nested Choice of Objects");
  const detailA1 = addNestedParameter(document, listA, "name");
  const detailA2 = addNestedParameter(document, listA, "value");

  const listB = createNestedList(document, "Array / List of Nested Choice of Objects");
  const detailB1 = addNestedParameter(document, listB, "name");

  runScript(document);

  const ids = [detailA1.id, detailA2.id, detailB1.id];
  assert.equal(new Set(ids).size, 3);
  for (const id of ids) {
    assert.ok(id.length > 0);
  }

  const plusA1 = listA.children[1].querySelector("button");
  const plusA2 = listA.children[3].querySelector("button");
  const plusB1 = listB.children[1].querySelector("button");

  plusA1.focus();
  plusA1.pressKey("Enter");

  assert.equal(detailA1.classList.contains("collapse"), false);
  assert.equal(detailA2.classList.contains("collapse"), true);
  assert.equal(detailB1.classList.contains("collapse"), true);
  assert.equal(plusA1.getAttribute("aria-expanded"), "true");
  assert.equal(plusA2.getAttribute("aria-expanded"), "false");
  assert.equal(plusB1.getAttribute("aria-expanded"), "false");
});

test("preserves existing ID on a parameter li and avoids colliding with existing DOM IDs", () => {
  const document = createFakeDocument();
  const blocker = document.createElement("div");
  blocker.id = "pipeline-step-details-1";
  document.body.appendChild(blocker);

  const ul = createNestedList(document);
  const existing = addNestedParameter(document, ul, "existingItem");
  existing.id = "custom-param-id";
  const generated = addNestedParameter(document, ul, "generatedItem");

  runScript(document);

  const plusExisting = ul.children[1].querySelector("button");
  const plusGenerated = ul.children[3].querySelector("button");

  assert.equal(existing.id, "custom-param-id");
  assert.equal(plusExisting.getAttribute("aria-controls"), "custom-param-id");
  assert.notEqual(generated.id, "pipeline-step-details-1");
  assert.equal(plusGenerated.getAttribute("aria-controls"), generated.id);
});

test("preserves PR #9512 single-link parameter entries as accessible anchors", () => {
  const document = createFakeDocument();
  const ul = createNestedList(document, "Nested Choice of Objects");
  const { li, anchor } = addLinkOnlyParameter(
    document,
    ul,
    "scmGit",
    "/doc/pipeline/steps/params/scmgit"
  );
  const normal = addNestedParameter(document, ul, "otherParam");

  runScript(document);

  const buttonsInLinkItem = collectAll(li, (n) => n.tagName === "BUTTON");
  assert.equal(buttonsInLinkItem.length, 0);
  assert.equal(li.classList.contains("collapse"), false);

  const iconLink = li.children[0];
  assert.equal(iconLink.tagName, "A");
  assert.equal(iconLink.getAttribute("class"), "app-button app-button--accordion");
  assert.equal(iconLink.getAttribute("href"), "/doc/pipeline/steps/params/scmgit");
  assert.equal(iconLink.getAttribute("title"), "scmGit");
  assert.equal(iconLink.getAttribute("aria-label"), "View scmGit documentation");

  const svg = iconLink.querySelector("svg");
  assert.ok(svg);
  assert.equal(svg.getAttribute("aria-hidden"), "true");
  assert.equal(svg.getAttribute("focusable"), "false");

  // Original parameter link remains untouched.
  assert.equal(anchor.getAttribute("href"), "/doc/pipeline/steps/params/scmgit");
  assert.equal(anchor.textContent, "scmGit");

  // Sibling expandable item still works normally.
  assert.equal(normal.classList.contains("collapse"), true);
});

test("defers initialization until DOMContentLoaded when document is loading", () => {
  const document = createFakeDocument("loading");
  const ul = createNestedList(document);
  const detailLi = addNestedParameter(document, ul, "deferredParam");

  runScript(document);
  assert.equal(collectAll(document.body, (n) => n.tagName === "BUTTON").length, 0);

  document.dispatchEvent("DOMContentLoaded");
  assert.equal(collectAll(document.body, (n) => n.tagName === "BUTTON").length, 2);
  assert.equal(detailLi.classList.contains("collapse"), true);
});

test("ignores non-Nested lists and prevents double initialization", () => {
  const document = createFakeDocument();
  const regularUl = createNestedList(document, "Regular Parameters");
  addNestedParameter(document, regularUl, "regularParam");

  const nestedUl = createNestedList(document, "Nested Object");
  addNestedParameter(document, nestedUl, "nestedParam");

  runScript(document);
  runScript(document);

  assert.equal(collectAll(regularUl, (n) => n.tagName === "BUTTON").length, 0);
  assert.equal(collectAll(nestedUl, (n) => n.tagName === "BUTTON").length, 2);
});

test("falls back to generic accessible labels when parameter text is empty", () => {
  const document = createFakeDocument();
  const ul = createNestedList(document);
  const detailLi = addNestedParameter(document, ul, "   ");

  runScript(document);

  const plus = ul.children[1].querySelector("button");
  const minus = detailLi.querySelector("button");
  assert.equal(plus.getAttribute("aria-label"), "Expand parameter details");
  assert.equal(minus.getAttribute("aria-label"), "Collapse parameter details");
});
