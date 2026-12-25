// Click an image in a blog post to view it full size in a lightbox.
// The image zooms between the post and the lightbox using FLIP: the enlarged copy
// is laid out at its final size, then transformed so it starts (or ends) exactly
// over the original. The original's position is read every frame, so the zoom
// stays on target even while the page scrolls.
// <picture> elements are copied whole, so light/dark variants follow the active theme.
document.addEventListener("DOMContentLoaded", () => {
  const images = document.querySelectorAll(
    ".blog-content .imageblock img, .blog-content .app-post-page__carousel img",
  );
  if (images.length === 0) {
    return;
  }

  const dialog = document.createElement("dialog");
  dialog.className = "app-lightbox";
  dialog.setAttribute("aria-label", "Enlarged image");
  document.body.appendChild(dialog);

  const duration = 300;
  const ease = (t) => 1 - Math.pow(1 - t, 4);
  const lerp = (a, b, t) => a + (b - a) * t;

  let source = null; // the image in the post
  let enlarged = null; // its copy in the lightbox
  let layout = null; // the copy's untransformed position in the lightbox
  let state = "closed"; // closed, opening, open, or closing
  let frame = null;
  let openToken = 0; // incremented on open/close/cancel to ignore stale async callbacks
  let activeGhost = null;
  let activeScrim = null;
  let activeCloseAnimations = [];
  let touchY = null;

  const setVar = (name, value) => dialog.style.setProperty(name, value);

  const resetDialog = () => {
    dialog.replaceChildren();
    dialog.classList.remove("app-lightbox--animating", "app-lightbox--dragging");
    dialog.style.removeProperty("--app-lightbox-backdrop");
    dialog.style.removeProperty("--app-lightbox-scale");
  };

  const clearTemporaryElements = () => {
    const animations = activeCloseAnimations;
    activeCloseAnimations = [];
    animations.forEach((animation) => {
      if (animation && typeof animation.cancel === "function") {
        animation.cancel();
      }
    });
    if (activeGhost) {
      activeGhost.remove();
      activeGhost = null;
    }
    if (activeScrim) {
      activeScrim.remove();
      activeScrim = null;
    }
  };

  const clearState = () => {
    source = null;
    enlarged = null;
    layout = null;
    touchY = null;
    state = "closed";
  };

  // Move the copy so it covers the given rect, by transforming it from its layout position.
  const coverRect = (rect) => {
    const x = rect.left - layout.left;
    const y = rect.top - layout.top;
    const scaleX = rect.width / layout.width;
    const scaleY = rect.height / layout.height;
    enlarged.style.transform = `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})`;
  };

  // Animate the copy between two rects (read every frame) and fade the backdrop.
  const animate = ({ from, to, fromBackdrop, toBackdrop, isActive }, done) => {
    cancelAnimationFrame(frame);
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();

    const step = (now) => {
      if (isActive && !isActive()) {
        frame = null;
        return;
      }
      const t = reduceMotion ? 1 : Math.min((now - start) / duration, 1);
      const e = ease(t);
      const a = from();
      const b = to();
      coverRect({
        left: lerp(a.left, b.left, e),
        top: lerp(a.top, b.top, e),
        width: lerp(a.width, b.width, e),
        height: lerp(a.height, b.height, e),
      });
      setVar("--app-lightbox-backdrop", lerp(fromBackdrop, toBackdrop, e));
      if (t < 1) {
        frame = requestAnimationFrame(step);
      } else {
        frame = null;
        done();
      }
    };
    frame = requestAnimationFrame(step);
  };

  const open = async (image) => {
    if (state !== "closed" || !enabled.matches) {
      return;
    }
    const token = ++openToken;
    state = "opening";
    source = image;

    const picture = image.closest("picture");
    const copy = (picture || image).cloneNode(true);
    const copyImg = copy.tagName === "IMG" ? copy : copy.querySelector("img");
    enlarged = copyImg;
    copyImg.classList.remove("app-lightbox__trigger");
    copyImg.removeAttribute("tabindex");
    copyImg.removeAttribute("role");
    // Make sure it has its size before it is measured.
    await copyImg.decode().catch(() => {});

    if (token !== openToken || state !== "opening" || !enabled.matches) {
      if (token === openToken) {
        clearState();
      }
      return;
    }

    dialog.classList.add("app-lightbox--animating");
    setVar("--app-lightbox-backdrop", 0);
    setVar("--app-lightbox-scale", 1);
    dialog.replaceChildren(copy);
    dialog.showModal();
    layout = copyImg.getBoundingClientRect();
    coverRect(image.getBoundingClientRect());
    image.style.visibility = "hidden";

    const isOpeningActive = () => token === openToken && state === "opening";
    animate(
      {
        from: () => image.getBoundingClientRect(),
        to: () => layout,
        fromBackdrop: 0,
        toBackdrop: 1,
        isActive: isOpeningActive,
      },
      () => {
        if (!isOpeningActive()) {
          return;
        }
        copyImg.style.transform = "";
        dialog.classList.remove("app-lightbox--animating");
        state = "open";
      },
    );
  };

  // Scrolling shrinks the image and fades the backdrop with the trackpad or
  // finger, and closes it once scrolled far enough. A short scroll springs back.
  // The page keeps scrolling behind the lightbox while it closes.
  const closeDistance = 80;
  let offset = 0;
  let settleTimer = null;

  const close = (options) => {
    const immediate = Boolean(options && options.immediate === true);
    if (state === "closed" || (!immediate && state === "closing")) {
      return;
    }

    const currentToken = ++openToken;
    clearTimeout(settleTimer);
    settleTimer = null;
    offset = 0;

    cancelAnimationFrame(frame);
    frame = null;

    const closingSource = source;
    const closingEnlarged = enlarged;
    const closingLayout = layout;
    const canAnimateClose =
      !immediate &&
      dialog.open &&
      Boolean(closingSource && closingEnlarged && closingLayout);

    if (!canAnimateClose) {
      clearTemporaryElements();
      if (dialog.open) {
        dialog.close();
      }
      resetDialog();
      if (closingSource) {
        closingSource.style.visibility = "";
      }
      clearState();
      return;
    }

    state = "closing";
    // Capture focus ownership before dialog.close() drops focus while source is hidden.
    const shouldRestoreFocus =
      document.activeElement === dialog ||
      (typeof dialog.contains === "function" &&
        dialog.contains(document.activeElement));

    // Start from wherever the copy is now, including any shrink from scrolling.
    const startRect = closingEnlarged.getBoundingClientRect();
    const startBackdrop = parseFloat(getComputedStyle(dialog, "::backdrop").opacity);
    const endRect = closingSource.getBoundingClientRect();

    // The page may still be scrolling (trackpad momentum), and the browser scrolls
    // on its own thread. A fixed overlay would lag a frame behind the page, so the
    // closing zoom runs on a copy placed in the page itself, which scrolls in step
    // with the original. Page coordinates don't change as the page scrolls.
    const ghost = document.createElement("div");
    ghost.className = "app-lightbox__ghost";
    ghost.append(closingEnlarged.closest("picture") || closingEnlarged);
    closingEnlarged.style.transform = "";
    Object.assign(ghost.style, {
      left: `${startRect.left + window.scrollX}px`,
      top: `${startRect.top + window.scrollY}px`,
      width: `${startRect.width}px`,
      height: `${startRect.height}px`,
    });

    const scrim = document.createElement("div");
    scrim.className = "app-lightbox__scrim";
    scrim.style.opacity = startBackdrop;

    activeGhost = ghost;
    activeScrim = scrim;
    document.body.append(scrim, ghost);
    dialog.close();
    resetDialog();

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const timing = {
      duration: reduceMotion ? 0 : duration,
      easing: "cubic-bezier(0.25, 1, 0.5, 1)",
      fill: "forwards",
    };
    const x = endRect.left - startRect.left;
    const y = endRect.top - startRect.top;
    const scaleX = endRect.width / startRect.width;
    const scaleY = endRect.height / startRect.height;
    const scrimAnimation = scrim.animate(
      [{ opacity: startBackdrop }, { opacity: 0 }],
      timing,
    );
    scrimAnimation.finished.catch(() => {});
    const ghostAnimation = ghost.animate(
      [
        { transform: "none" },
        { transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` },
      ],
      timing,
    );
    activeCloseAnimations = [scrimAnimation, ghostAnimation];

    ghostAnimation.finished
      .catch(() => {})
      .finally(() => {
        if (currentToken !== openToken) {
          return;
        }
        if (closingSource) {
          closingSource.style.visibility = "";
        }
        clearTemporaryElements();
        clearState();
        if (
          shouldRestoreFocus &&
          enabled.matches &&
          closingSource &&
          closingSource.isConnected &&
          closingSource.classList.contains("app-lightbox__trigger") &&
          (document.activeElement === document.body ||
            document.activeElement == null) &&
          typeof closingSource.focus === "function"
        ) {
          closingSource.focus({ preventScroll: true });
        }
      });
  };

  // Close on click anywhere or on Esc.
  dialog.addEventListener("click", close);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
  });

  const moveBy = (delta) => {
    if (state !== "open") {
      return;
    }
    offset += delta;
    const progress = Math.min(Math.abs(offset) / closeDistance, 1);
    dialog.classList.add("app-lightbox--dragging");
    setVar("--app-lightbox-scale", 1 - progress * 0.1);
    setVar("--app-lightbox-backdrop", 1 - progress);
    clearTimeout(settleTimer);
    if (progress === 1) {
      close();
      return;
    }
    settleTimer = setTimeout(() => {
      offset = 0;
      dialog.classList.remove("app-lightbox--dragging");
      setVar("--app-lightbox-scale", 1);
      setVar("--app-lightbox-backdrop", 1);
    }, 150);
  };

  dialog.addEventListener("wheel", (event) => moveBy(event.deltaY), {
    passive: true,
  });

  dialog.addEventListener("touchstart", (event) => {
    touchY = event.touches[0].clientY;
  });
  dialog.addEventListener(
    "touchmove",
    (event) => {
      if (touchY === null) {
        return;
      }
      const y = event.touches[0].clientY;
      moveBy(touchY - y);
      touchY = y;
    },
    { passive: true },
  );
  dialog.addEventListener("touchend", () => {
    touchY = null;
  });

  // On phones, images already fill the screen and pinch-to-zoom does the job,
  // so the lightbox is only offered above the site's 768px breakpoint.
  const enabled = window.matchMedia("(min-width: 769px)");

  // Images that already link somewhere keep their link.
  const triggers = [...images].filter((image) => !image.closest("a"));

  triggers.forEach((image) => {
    image.addEventListener("click", () => {
      if (enabled.matches) {
        open(image);
      }
    });
    image.addEventListener("keydown", (event) => {
      if (enabled.matches && (event.key === "Enter" || event.key === " ")) {
        event.preventDefault();
        open(image);
      }
    });
  });

  const update = () => {
    triggers.forEach((image) => {
      if (enabled.matches) {
        image.classList.add("app-lightbox__trigger");
        image.tabIndex = 0;
        image.setAttribute("role", "button");
      } else {
        image.classList.remove("app-lightbox__trigger");
        image.removeAttribute("tabindex");
        image.removeAttribute("role");
      }
    });
    if (!enabled.matches && state !== "closed") {
      close({ immediate: true });
    }
  };
  update();
  enabled.addEventListener("change", update);
});
