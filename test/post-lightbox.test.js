const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const LIGHTBOX_JS_PATH = path.resolve(__dirname, "..", "content", "js", "post-lightbox.js");
const LIGHTBOX_JS_SOURCE = fs.readFileSync(LIGHTBOX_JS_PATH, "utf8");

function createDeferred() {
  let resolve;
  let reject;
  const promise = new Promise((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createClassList() {
  const set = new Set();
  return {
    add(...names) {
      for (const name of names) set.add(name);
    },
    remove(...names) {
      for (const name of names) set.delete(name);
    },
    contains(name) {
      return set.has(name);
    },
    toArray() {
      return [...set];
    },
  };
}

function createStyle() {
  const props = new Map();
  return {
    visibility: "",
    transform: "",
    opacity: "",
    left: "",
    top: "",
    width: "",
    height: "",
    setProperty(name, value) {
      props.set(name, String(value));
    },
    removeProperty(name) {
      props.delete(name);
    },
    getPropertyValue(name) {
      return props.get(name) || "";
    },
  };
}

function createEventTarget() {
  const listeners = new Map();
  return {
    addEventListener(type, handler) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(handler);
    },
    dispatchEvent(event) {
      const evt = event || {};
      if (typeof evt.preventDefault !== "function") {
        evt.preventDefault = () => {
          evt.defaultPrevented = true;
        };
      }
      for (const handler of listeners.get(evt.type) || []) {
        handler(evt);
      }
      return evt;
    },
    listenerCount(type) {
      return (listeners.get(type) || []).length;
    },
  };
}

function createLightboxHarness(options = {}) {
  const desktopEnabled = options.enabled !== false;
  const reduceMotion = Boolean(options.reduceMotion);
  const decodeQueue = [];
  const animationQueue = [];
  const rafQueue = new Map();
  let nextRafId = 1;
  let now = 0;

  const createdElements = [];
  const bodyChildren = [];
  const focusCalls = [];

  const document = Object.assign(createEventTarget(), {
    activeElement: null,
    body: {
      children: bodyChildren,
      append(...nodes) {
        for (const node of nodes) {
          node.parentNode = this;
          bodyChildren.push(node);
        }
      },
      appendChild(node) {
        node.parentNode = this;
        bodyChildren.push(node);
        return node;
      },
    },
    createElement(tagName) {
      const upper = tagName.toUpperCase();
      const target = createEventTarget();
      const el = Object.assign(target, {
        tagName: upper,
        className: "",
        classList: createClassList(),
        style: createStyle(),
        children: [],
        attributes: new Map(),
        parentNode: null,
        open: false,
        showModalCalls: 0,
        closeCalls: 0,
        setAttribute(name, value) {
          el.attributes.set(name, String(value));
          if (name === "tabindex") el.tabIndex = Number(value);
        },
        getAttribute(name) {
          return el.attributes.has(name) ? el.attributes.get(name) : null;
        },
        removeAttribute(name) {
          el.attributes.delete(name);
          if (name === "tabindex") delete el.tabIndex;
        },
        append(...nodes) {
          for (const node of nodes) {
            node.parentNode = el;
            el.children.push(node);
          }
        },
        replaceChildren(...nodes) {
          for (const child of el.children) child.parentNode = null;
          el.children = [];
          for (const node of nodes) {
            node.parentNode = el;
            el.children.push(node);
          }
        },
        remove() {
          if (el.parentNode && Array.isArray(el.parentNode.children)) {
            const idx = el.parentNode.children.indexOf(el);
            if (idx >= 0) el.parentNode.children.splice(idx, 1);
          }
          el.parentNode = null;
        },
        contains(other) {
          if (other === el) return true;
          return el.children.some((c) => typeof c.contains === "function" && c.contains(other));
        },
        getBoundingClientRect() {
          if (el.className === "app-lightbox__ghost" || el.tagName === "IMG") {
            return { left: 100, top: 80, width: 400, height: 300 };
          }
          return { left: 0, top: 0, width: 1280, height: 900 };
        },
        showModal() {
          el.showModalCalls += 1;
          el.open = true;
          // Mirror native browser behavior: focus moves into the modal dialog.
          document.activeElement = el;
        },
        close() {
          el.closeCalls += 1;
          el.open = false;
          // Mirror native Chrome behavior verified in real browser:
          // if the triggering source is visibility:hidden, focus drops to body.
          const currentSource = images.find((img) => img.style.visibility === "hidden");
          if (currentSource && (document.activeElement === el || el.contains(document.activeElement))) {
            document.activeElement = document.body;
          }
        },
        animate(keyframes, timing) {
          const deferred = createDeferred();
          const anim = {
            element: el,
            keyframes,
            timing,
            cancelled: false,
            finished: deferred.promise,
            resolve() {
              deferred.resolve();
            },
            cancel() {
              anim.cancelled = true;
              const err = new Error("Animation cancelled");
              err.name = "AbortError";
              deferred.reject(err);
            },
          };
          animationQueue.push(anim);
          return anim;
        },
      });
      createdElements.push(el);
      return el;
    },
    querySelectorAll() {
      return images;
    },
  });
  document.activeElement = document.body;

  const images = (options.imageRects || [{ left: 20, top: 40, width: 200, height: 150 }]).map(
    (rect, index) => {
      const target = createEventTarget();
      const attributes = new Map();
      const img = Object.assign(target, {
        id: `img-${index}`,
        tagName: "IMG",
        isConnected: true,
        classList: createClassList(),
        style: createStyle(),
        closest() {
          return null;
        },
        setAttribute(name, value) {
          attributes.set(name, String(value));
          if (name === "tabindex") img.tabIndex = Number(value);
        },
        getAttribute(name) {
          return attributes.has(name) ? attributes.get(name) : null;
        },
        removeAttribute(name) {
          attributes.delete(name);
          if (name === "tabindex") delete img.tabIndex;
        },
        getBoundingClientRect() {
          return rect;
        },
        focus(opts) {
          focusCalls.push({ imageId: img.id, visibilityAtFocus: img.style.visibility, opts });
          document.activeElement = img;
        },
        cloneNode() {
          const clone = {
            tagName: "IMG",
            classList: createClassList(),
            style: createStyle(),
            parentNode: null,
            attributes: new Map(attributes),
            closest() {
              return null;
            },
            removeAttribute(name) {
              clone.attributes.delete(name);
              if (name === "tabindex") delete clone.tabIndex;
            },
            getBoundingClientRect() {
              return { left: 100, top: 80, width: 600, height: 450 };
            },
            decode() {
              if (decodeQueue.length > 0) {
                return decodeQueue.shift().promise;
              }
              if (options.decodeFactory) {
                return options.decodeFactory(index);
              }
              return Promise.resolve();
            },
          };
          return clone;
        },
      });
      return img;
    }
  );

  const enabledMediaQuery = Object.assign(createEventTarget(), {
    matches: desktopEnabled,
  });
  const reduceMotionQuery = Object.assign(createEventTarget(), {
    matches: reduceMotion,
  });

  const window = {
    scrollX: 0,
    scrollY: 0,
    document,
    matchMedia(query) {
      if (query === "(min-width: 769px)") return enabledMediaQuery;
      if (query === "(prefers-reduced-motion: reduce)") return reduceMotionQuery;
      return { matches: false, addEventListener() {} };
    },
  };

  const sandbox = {
    window,
    document,
    performance: { now: () => now },
    requestAnimationFrame(cb) {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame(id) {
      rafQueue.delete(id);
    },
    getComputedStyle() {
      return { opacity: "1" };
    },
    setTimeout,
    clearTimeout,
    Object,
    Math,
    Promise,
    console,
  };

  vm.createContext(sandbox);
  vm.runInContext(LIGHTBOX_JS_SOURCE, sandbox, { filename: LIGHTBOX_JS_PATH });
  document.dispatchEvent({ type: "DOMContentLoaded" });

  const dialog = bodyChildren.find((el) => el.tagName === "DIALOG");

  async function flushMicrotasks(turns = 5) {
    for (let i = 0; i < turns; i++) {
      await Promise.resolve();
    }
  }

  function stepAnimationFrame(dt = 0) {
    now += dt;
    const pending = [...rafQueue.entries()];
    rafQueue.clear();
    for (const [, cb] of pending) {
      cb(now);
    }
  }

  function setDesktop(matches) {
    enabledMediaQuery.matches = matches;
    enabledMediaQuery.dispatchEvent({ type: "change", matches });
  }

  function getGhosts() {
    return bodyChildren.filter((el) => el.className === "app-lightbox__ghost");
  }

  function getScrims() {
    return bodyChildren.filter((el) => el.className === "app-lightbox__scrim");
  }

  function finishPendingAnimations() {
    const pending = animationQueue.splice(0, animationQueue.length);
    for (const anim of pending) {
      if (!anim.cancelled) anim.resolve();
    }
    return pending;
  }

  return {
    document,
    images,
    dialog,
    focusCalls,
    decodeQueue,
    animationQueue,
    rafQueue,
    bodyChildren,
    flushMicrotasks,
    stepAnimationFrame,
    setDesktop,
    getGhosts,
    getScrims,
    finishPendingAnimations,
  };
}

test("Escape restores focus with preventScroll after source becomes visible again", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];

  trigger.focus();
  trigger.dispatchEvent({ type: "keydown", key: "Enter" });
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, true);
  assert.equal(trigger.style.visibility, "hidden");
  assert.equal(h.document.activeElement, h.dialog);

  // Finish opening animation
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);

  // Clear initial focus call from test setup
  h.focusCalls.length = 0;

  // Press Escape (triggers cancel event on dialog)
  const cancelEvent = h.dialog.dispatchEvent({ type: "cancel" });
  assert.equal(cancelEvent.defaultPrevented, true);
  assert.equal(h.dialog.open, false);
  // Source is still hidden during close animation; focus must NOT be restored yet
  assert.equal(trigger.style.visibility, "hidden");
  assert.equal(h.focusCalls.length, 0);
  assert.equal(h.getGhosts().length, 1);
  assert.equal(h.getScrims().length, 1);

  // Finish closing animation
  h.finishPendingAnimations();
  await h.flushMicrotasks();

  assert.equal(trigger.style.visibility, "");
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
  assert.equal(h.focusCalls.length, 1);
  assert.equal(h.focusCalls[0].imageId, "img-0");
  assert.equal(h.focusCalls[0].visibilityAtFocus, "");
  assert.equal(h.focusCalls[0].opts.preventScroll, true);
  assert.equal(h.document.activeElement, trigger);
});

test("does not steal focus if the user moves focus elsewhere during closing", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];
  const otherElement = { id: "other-link" };

  trigger.focus();
  trigger.dispatchEvent({ type: "keydown", key: "Enter" });
  await h.flushMicrotasks();
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);
  h.focusCalls.length = 0;

  h.dialog.dispatchEvent({ type: "cancel" });
  // User deliberately focuses another element before closing finishes
  h.document.activeElement = otherElement;

  h.finishPendingAnimations();
  await h.flushMicrotasks();

  assert.equal(trigger.style.visibility, "");
  assert.equal(h.focusCalls.length, 0);
  assert.equal(h.document.activeElement, otherElement);
});

test("does not steal focus if focus was outside the dialog when closing", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];
  const otherElement = { id: "outside-control" };

  trigger.dispatchEvent({ type: "click" });
  await h.flushMicrotasks();
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);
  h.focusCalls.length = 0;

  h.document.activeElement = otherElement;
  h.dialog.dispatchEvent({ type: "cancel" });
  h.finishPendingAnimations();
  await h.flushMicrotasks();

  assert.equal(h.focusCalls.length, 0);
  assert.equal(h.document.activeElement, otherElement);
});

test("resizing below 769px during pending decode() cancels opening cleanly", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];
  const decodeDeferred = createDeferred();
  h.decodeQueue.push(decodeDeferred);

  trigger.dispatchEvent({ type: "click" });
  await h.flushMicrotasks(2);
  assert.equal(h.dialog.showModalCalls, 0);

  // Resize to mobile while decode() is still pending
  h.setDesktop(false);
  assert.equal(trigger.classList.contains("app-lightbox__trigger"), false);
  assert.equal(trigger.getAttribute("role"), null);
  assert.equal(trigger.getAttribute("tabindex"), null);
  assert.equal(trigger.style.visibility, "");
  assert.equal(h.dialog.open, false);

  // Resolving stale decode() must not reopen the dialog
  decodeDeferred.resolve();
  await h.flushMicrotasks();

  assert.equal(h.dialog.showModalCalls, 0);
  assert.equal(h.dialog.open, false);
  assert.equal(trigger.style.visibility, "");
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
});

test("resizing below 769px during opening animation closes dialog and clears state", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];

  trigger.focus();
  trigger.dispatchEvent({ type: "keydown", key: "Enter" });
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, true);
  assert.equal(trigger.style.visibility, "hidden");
  assert.equal(h.rafQueue.size, 1);
  h.focusCalls.length = 0;

  // Mid-opening animation resize to mobile
  h.setDesktop(false);

  assert.equal(h.dialog.open, false);
  assert.equal(h.dialog.classList.contains("app-lightbox--animating"), false);
  assert.equal(trigger.style.visibility, "");
  assert.equal(trigger.classList.contains("app-lightbox__trigger"), false);
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
  assert.equal(h.rafQueue.size, 0);
  // Must not restore focus to a trigger that is no longer eligible on mobile
  assert.equal(h.focusCalls.length, 0);
});

test("resizing below 769px during closing animation removes ghost/scrim and cancels animations", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];

  trigger.focus();
  trigger.dispatchEvent({ type: "keydown", key: "Enter" });
  await h.flushMicrotasks();
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);
  h.focusCalls.length = 0;

  h.dialog.dispatchEvent({ type: "cancel" });
  assert.equal(h.getGhosts().length, 1);
  assert.equal(h.getScrims().length, 1);

  h.setDesktop(false);
  await h.flushMicrotasks();

  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
  assert.equal(trigger.style.visibility, "");
  assert.equal(h.animationQueue.every((a) => a.cancelled), true);
  assert.equal(h.focusCalls.length, 0);
});

test("rejected decode() still opens and closes cleanly without leaving hidden images or stale state", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];
  const rejected = createDeferred();
  h.decodeQueue.push(rejected);

  trigger.dispatchEvent({ type: "click" });
  rejected.reject(new Error("EncodingError"));
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, true);
  assert.equal(trigger.style.visibility, "hidden");
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);

  h.dialog.dispatchEvent({ type: "click" });
  h.finishPendingAnimations();
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, false);
  assert.equal(trigger.style.visibility, "");
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
});

test("repeated open/close cycles leave no ghost or scrim elements", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];

  for (let i = 0; i < 3; i++) {
    trigger.dispatchEvent({ type: "click" });
    await h.flushMicrotasks();
    assert.equal(h.dialog.open, true);

    h.stepAnimationFrame(0);
    h.stepAnimationFrame(350);

    h.dialog.dispatchEvent({ type: "click" });
    assert.equal(h.getGhosts().length, 1);
    assert.equal(h.getScrims().length, 1);

    h.finishPendingAnimations();
    await h.flushMicrotasks();

    assert.equal(h.dialog.open, false);
    assert.equal(trigger.style.visibility, "");
    assert.equal(h.getGhosts().length, 0);
    assert.equal(h.getScrims().length, 0);
  }
});

test("cancelled opening operation cannot affect a subsequent opening operation", async () => {
  const h = createLightboxHarness({
    imageRects: [
      { left: 10, top: 20, width: 200, height: 150 },
      { left: 30, top: 40, width: 220, height: 160 },
    ],
  });
  const [imgA, imgB] = h.images;

  const decodeA = createDeferred();
  const decodeB = createDeferred();
  h.decodeQueue.push(decodeA, decodeB);

  // Start opening imgA (stuck on decodeA)
  imgA.dispatchEvent({ type: "click" });
  await h.flushMicrotasks(2);

  // Cancel via resize to mobile, then return to desktop
  h.setDesktop(false);
  h.setDesktop(true);

  // Start opening imgB and let it open
  imgB.focus();
  imgB.dispatchEvent({ type: "keydown", key: "Enter" });
  decodeB.resolve();
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, true);
  assert.equal(h.dialog.showModalCalls, 1);
  assert.equal(imgA.style.visibility, "");
  assert.equal(imgB.style.visibility, "hidden");

  // Now the stale decodeA resolves — it must NOT reopen or overwrite imgB
  decodeA.resolve();
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, true);
  assert.equal(h.dialog.showModalCalls, 1);
  assert.equal(imgA.style.visibility, "");
  assert.equal(imgB.style.visibility, "hidden");

  // Complete imgB's open & close cycle cleanly
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);
  h.focusCalls.length = 0;

  h.dialog.dispatchEvent({ type: "cancel" });
  h.finishPendingAnimations();
  await h.flushMicrotasks();

  assert.equal(imgB.style.visibility, "");
  assert.equal(h.focusCalls.length, 1);
  assert.equal(h.focusCalls[0].imageId, "img-1");
  assert.equal(h.focusCalls[0].opts.preventScroll, true);
});

test("backdrop click dismissal restores focus after source becomes visible again", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];

  trigger.focus();
  trigger.dispatchEvent({ type: "click" });
  await h.flushMicrotasks();
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);
  h.focusCalls.length = 0;

  h.dialog.dispatchEvent({ type: "click" });
  assert.equal(h.dialog.open, false);
  assert.equal(trigger.style.visibility, "hidden");
  assert.equal(h.focusCalls.length, 0);

  h.finishPendingAnimations();
  await h.flushMicrotasks();

  assert.equal(trigger.style.visibility, "");
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
  assert.equal(h.focusCalls.length, 1);
  assert.equal(h.focusCalls[0].imageId, "img-0");
  assert.equal(h.focusCalls[0].visibilityAtFocus, "");
  assert.equal(h.focusCalls[0].opts.preventScroll, true);
  assert.equal(h.document.activeElement, trigger);
});

test("decode rejection after responsive disable does not open dialog or leave stale state", async () => {
  const h = createLightboxHarness();
  const trigger = h.images[0];
  const decodeDeferred = createDeferred();
  h.decodeQueue.push(decodeDeferred);

  trigger.dispatchEvent({ type: "click" });
  await h.flushMicrotasks(2);
  assert.equal(h.dialog.showModalCalls, 0);

  h.setDesktop(false);
  decodeDeferred.reject(new Error("EncodingError"));
  await h.flushMicrotasks();

  assert.equal(h.dialog.showModalCalls, 0);
  assert.equal(h.dialog.open, false);
  assert.equal(trigger.style.visibility, "");
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
});

test("returning to desktop after mid-closing responsive teardown allows opening another image", async () => {
  const h = createLightboxHarness({
    imageRects: [
      { left: 10, top: 20, width: 200, height: 150 },
      { left: 30, top: 40, width: 220, height: 160 },
    ],
  });
  const [imgA, imgB] = h.images;

  // Open imgA, begin closing, then tear down via mobile resize
  imgA.focus();
  imgA.dispatchEvent({ type: "keydown", key: "Enter" });
  await h.flushMicrotasks();
  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);

  h.dialog.dispatchEvent({ type: "cancel" });
  assert.equal(h.getGhosts().length, 1);
  assert.equal(h.getScrims().length, 1);

  h.setDesktop(false);
  await h.flushMicrotasks();
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
  assert.equal(imgA.style.visibility, "");

  // Return to desktop and open imgB cleanly
  h.setDesktop(true);
  assert.equal(imgB.classList.contains("app-lightbox__trigger"), true);
  assert.equal(imgB.getAttribute("role"), "button");

  imgB.focus();
  imgB.dispatchEvent({ type: "keydown", key: "Enter" });
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, true);
  assert.equal(imgA.style.visibility, "");
  assert.equal(imgB.style.visibility, "hidden");

  h.stepAnimationFrame(0);
  h.stepAnimationFrame(350);
  h.focusCalls.length = 0;

  h.dialog.dispatchEvent({ type: "cancel" });
  h.finishPendingAnimations();
  await h.flushMicrotasks();

  assert.equal(h.dialog.open, false);
  assert.equal(imgB.style.visibility, "");
  assert.equal(h.getGhosts().length, 0);
  assert.equal(h.getScrims().length, 0);
  assert.equal(h.focusCalls.length, 1);
  assert.equal(h.focusCalls[0].imageId, "img-1");
  assert.equal(h.focusCalls[0].opts.preventScroll, true);
});
