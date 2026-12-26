(function () {
  "use strict";

  const FILTER_PARAM = "filter";
  const LABEL_ID_PREFIX = "initiative-label-";

  function getLabelFromSelector(selector) {
    if (!selector || typeof selector.id !== "string") {
      return null;
    }
    if (!selector.id.startsWith(LABEL_ID_PREFIX)) {
      return null;
    }
    return selector.id.slice(LABEL_ID_PREFIX.length);
  }

  function getCanonicalLabelMap(selectors) {
    const labelMap = new Map();
    for (let i = 0; i < selectors.length; i++) {
      const label = getLabelFromSelector(selectors[i]);
      if (label) {
        labelMap.set(label.toLowerCase(), label);
      }
    }
    return labelMap;
  }

  function parseFiltersFromSearch(search, canonicalLabels) {
    const params = new URLSearchParams(search);
    const rawValues = params.getAll(FILTER_PARAM);
    const selected = new Set();

    for (let i = 0; i < rawValues.length; i++) {
      const tokens = rawValues[i].split(",");
      for (let j = 0; j < tokens.length; j++) {
        const normalized = tokens[j].trim().toLowerCase();
        if (!normalized) {
          continue;
        }
        const canonical = canonicalLabels.get(normalized);
        if (canonical) {
          selected.add(canonical);
        }
      }
    }

    return selected;
  }

  function buildUpdatedUrl(href, selectedLabels) {
    const url = new URL(href);
    url.searchParams.delete(FILTER_PARAM);

    const queryParts = [];
    url.searchParams.forEach(function (value, key) {
      queryParts.push(encodeURIComponent(key) + "=" + encodeURIComponent(value));
    });

    if (selectedLabels.length > 0) {
      queryParts.push(
        FILTER_PARAM + "=" + selectedLabels.map(encodeURIComponent).join(",")
      );
    }

    const search = queryParts.length > 0 ? "?" + queryParts.join("&") : "";
    return url.pathname + search + url.hash;
  }

  function syncUrlWithFilters(selectedLabels) {
    if (!window.history || typeof window.history.replaceState !== "function") {
      return;
    }
    const currentUrl =
      window.location.pathname + window.location.search + window.location.hash;
    const nextUrl = buildUpdatedUrl(window.location.href, selectedLabels);
    if (nextUrl !== currentUrl) {
      try {
        window.history.replaceState(window.history.state, "", nextUrl);
      } catch (e) {
        // Ignore restricted history contexts (e.g., file:// URLs)
      }
    }
  }

  function filterRoadmap(syncUrl) {
    // Declare variables
    const selectors = document.getElementsByClassName("initiative-selector");
    const filters = [];
    const selectedLabels = [];
    let filterInitiatives = false;
    for (let i = 0; i < selectors.length; i++) {
      const selector = selectors[i];
      if (selector.checked == true) {
        filters.push(selector.id);
        const label = getLabelFromSelector(selector);
        if (label) {
          selectedLabels.push(label);
        }
        filterInitiatives = true;
      }
    }

    //table = document.getElementsByClassName("roadmap-table");
    const categoryHeaders = document.getElementsByClassName("status-category");
    const categoryInitiatives = document.getElementsByClassName("category-initiatives");

    for (let categoryId = 0; categoryId < categoryInitiatives.length; categoryId++) {
      const initiatives = categoryInitiatives[categoryId].getElementsByClassName("initiative");
      let hasInitiativesToDisplay = false;

      // Loop through all table rows, and hide those who don't match the search query
      for (let i = 0; i < initiatives.length; i++) {
        const initiative = initiatives[i];
        let display = !filterInitiatives;
        for (let j = 0; j < filters.length; j++) {
          if (initiative.classList.contains(filters[j])) {
            display = true;
            break;
          }
        }
        if (display) {
          hasInitiativesToDisplay = true;
          initiative.style.display = "";
        } else {
          bootstrap.Tooltip.getInstance?.(initiative.firstElementChild)?.hide();
          initiative.style.display = "none";
        }
        initiative.hidden = !display;
      }

      categoryInitiatives[categoryId].hidden = !hasInitiativesToDisplay;
      categoryHeaders[categoryId].hidden = !hasInitiativesToDisplay;
      if (hasInitiativesToDisplay) {
        categoryHeaders[categoryId].style.display = "";
      } else {
        categoryHeaders[categoryId].style.display = "none";
      }
    }

    if (syncUrl !== false) {
      syncUrlWithFilters(selectedLabels);
    }
  }

  function applyFiltersFromUrl(forceSync) {
    const params = new URLSearchParams(window.location.search);
    if (!forceSync && !params.has(FILTER_PARAM)) {
      return;
    }

    const selectors = document.getElementsByClassName("initiative-selector");
    const canonicalLabels = getCanonicalLabelMap(selectors);
    const selectedLabels = parseFiltersFromSearch(
      window.location.search,
      canonicalLabels
    );

    for (let i = 0; i < selectors.length; i++) {
      const selector = selectors[i];
      const label = getLabelFromSelector(selector);
      selector.checked = label !== null && selectedLabels.has(label);
    }

    filterRoadmap(false);
  }

  function initRoadmapFilters() {
    const filters = document.getElementsByClassName("roadmap-filters")[0];
    if (filters) {
      filters.addEventListener("change", filterRoadmap);
      filters.hidden = false;
    }
    applyFiltersFromUrl(false);
    filterRoadmap(false);
    if (window.anchors) {
      window.anchors.add("#jenkins-roadmap, #references");
    }
  }

  window.filterRoadmap = filterRoadmap;

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initRoadmapFilters);
  } else {
    initRoadmapFilters();
  }

  window.addEventListener("popstate", function () {
    applyFiltersFromUrl(true);
  });

  window.addEventListener("pageshow", function () {
    applyFiltersFromUrl(false);
    filterRoadmap(false);
  });

  window.addEventListener("load", function() {
    const tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'));
    const tooltipList = tooltipTriggerList.map(function (tooltipTriggerEl) {
      return new bootstrap.Tooltip(tooltipTriggerEl, { container: "body" });
    });
  });
})();
