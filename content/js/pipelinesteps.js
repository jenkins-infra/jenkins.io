(function () {
  "use strict";

  const SVG_NS = "http://www.w3.org/2000/svg";
  const ACCORDION_BUTTON_CLASS = "app-button app-button--accordion";
  const PLUS_PATH = "M256 112v288M400 256H112";
  const MINUS_PATH = "M400 256H112";
  const INITIALIZED_ATTR = "data-pipeline-accordion-ready";
  const DETAILS_ID_PREFIX = "pipeline-step-details-";

  let detailsIdCounter = 0;

  function normalizeLabel(element) {
    return (element.textContent || element.innerText || "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function createIconSvg(pathData) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 512 512");
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");

    const path = document.createElementNS(SVG_NS, "path");
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", "currentColor");
    path.setAttribute("stroke-linecap", "round");
    path.setAttribute("stroke-linejoin", "round");
    path.setAttribute("stroke-width", "32");
    path.setAttribute("d", pathData);

    svg.appendChild(path);
    return svg;
  }

  function allocateDetailsId() {
    let candidate;
    do {
      detailsIdCounter += 1;
      candidate = DETAILS_ID_PREFIX + detailsIdCounter;
    } while (document.getElementById && document.getElementById(candidate));
    return candidate;
  }

  function createToggleButton(action, label, pathData, detailsId, expanded) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = ACCORDION_BUTTON_CLASS;
    button.setAttribute(
      "aria-label",
      label ? action + " " + label : action + " parameter details"
    );
    button.setAttribute("aria-expanded", expanded ? "true" : "false");
    button.setAttribute("aria-controls", detailsId);
    button.appendChild(createIconSvg(pathData));
    return button;
  }

  function createParameterLink(href, label) {
    const anchor = document.createElement("a");
    anchor.className = ACCORDION_BUTTON_CLASS;
    anchor.setAttribute("href", href);
    anchor.setAttribute("title", label);
    anchor.setAttribute(
      "aria-label",
      label ? "View " + label + " documentation" : "View parameter documentation"
    );
    anchor.appendChild(createIconSvg(PLUS_PATH));
    return anchor;
  }

  function makeListCollapsible(children) {
    const items = Array.prototype.slice.call(children);
    for (let i = 0; i < items.length; i++) {
      const li = items[i];
      if (!li || li.tagName !== "LI" || !li.children || !li.children[0]) {
        continue;
      }
      if (li.hasAttribute && li.hasAttribute(INITIALIZED_ATTR)) {
        continue;
      }

      const firstChild = li.children[0];
      const label = normalizeLabel(firstChild);

      // An item holding only a link to a separate parameter page (such as scmGit) has nothing to expand.
      // Keep its "+" icon, but make it a link to that page, so a single click opens it.
      if (li.children.length === 1 && firstChild.querySelector) {
        const link = firstChild.querySelector("a[href]");
        if (link) {
          const iconLink = createParameterLink(link.getAttribute("href"), label);
          li.insertBefore(iconLink, li.firstChild);
          li.setAttribute(INITIALIZED_ATTR, "true");
          continue;
        }
      }

      const detailsId = li.id || allocateDetailsId();
      if (!li.id) {
        li.id = detailsId;
      }

      const plus = createToggleButton("Expand", label, PLUS_PATH, detailsId, false);
      const minus = createToggleButton("Collapse", label, MINUS_PATH, detailsId, false);

      firstChild.insertBefore(minus, firstChild.firstChild);

      const expander = document.createElement("li");
      const code = document.createElement("code");
      code.textContent = label;
      expander.appendChild(plus);
      expander.appendChild(code);
      expander.setAttribute(INITIALIZED_ATTR, "true");

      const setExpanded = function (expanded, sourceButton) {
        const hadFocus = document.activeElement === sourceButton;
        expander.classList.toggle("collapse", expanded);
        li.classList.toggle("collapse", !expanded);

        const state = expanded ? "true" : "false";
        plus.setAttribute("aria-expanded", state);
        minus.setAttribute("aria-expanded", state);

        if (hadFocus) {
          const target = expanded ? minus : plus;
          if (target && typeof target.focus === "function") {
            target.focus();
          }
        }
      };

      plus.addEventListener("click", function () {
        setExpanded(true, plus);
      });
      minus.addEventListener("click", function () {
        setExpanded(false, minus);
      });

      li.parentNode.insertBefore(expander, li);
      li.classList.add("collapse");
      li.setAttribute(INITIALIZED_ATTR, "true");
    }
  }

  function initPipelineStepsAccordion() {
    const headers = document.querySelectorAll("ul > b");
    for (let i = 0; i < headers.length; i++) {
      const header = headers[i];
      if ((header.textContent || "").indexOf("Nested") === -1) {
        continue;
      }
      if (header.parentNode && header.parentNode.children) {
        makeListCollapsible(header.parentNode.children);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initPipelineStepsAccordion);
  } else {
    initPipelineStepsAccordion();
  }
})();
