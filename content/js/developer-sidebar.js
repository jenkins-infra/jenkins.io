(function () {
  "use strict";

  var STORAGE_KEY = "jenkins-dev-docs-sidebar-collapsed";
  var DESKTOP_QUERY = "(min-width: 992px)";
  var COLLAPSED_CLASS = "dev-doc-sidebar-collapsed";
  var DRAWER_OPEN_CLASS = "dev-doc-drawer-open";
  var SCROLL_LOCK_CLASS = "dev-doc-drawer-scroll-lock";
  var JS_CLASS = "dev-doc-js";
  var FOCUSABLE_SELECTOR =
    'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

  var root = document.documentElement;
  var sidebar = document.getElementById("sidebar-menu");
  var quickNav = document.querySelector("[data-dev-doc-quick-nav]");
  var hideBtn = document.querySelector("[data-dev-doc-sidebar-hide]");
  var showBtn = document.querySelector("[data-dev-doc-sidebar-show]");
  var backdrop = document.querySelector("[data-dev-doc-sidebar-backdrop]");

  if (!sidebar || !quickNav || !hideBtn || !showBtn) {
    return;
  }

  root.classList.add(JS_CLASS);

  var desktopMql = window.matchMedia(DESKTOP_QUERY);
  var drawerOpen = false;

  function readCollapsedPreference() {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === "true";
    } catch (e) {
      return false;
    }
  }

  function writeCollapsedPreference(collapsed) {
    try {
      if (collapsed) {
        window.localStorage.setItem(STORAGE_KEY, "true");
      } else {
        window.localStorage.removeItem(STORAGE_KEY);
      }
    } catch (e) {
      // Ignore storage errors (e.g., private browsing or restricted contexts)
    }
  }

  var isCollapsedDesktop =
    root.classList.contains(COLLAPSED_CLASS) || readCollapsedPreference();

  function isDesktop() {
    return desktopMql.matches;
  }

  function syncState() {
    var desktop = isDesktop();

    root.classList.toggle(COLLAPSED_CLASS, isCollapsedDesktop);

    if (desktop) {
      drawerOpen = false;
      root.classList.remove(DRAWER_OPEN_CLASS);
      document.body.classList.remove(SCROLL_LOCK_CLASS);

      var sidebarVisible = !isCollapsedDesktop;
      sidebar.hidden = !sidebarVisible;
      sidebar.removeAttribute("role");
      sidebar.removeAttribute("aria-modal");
      sidebar.removeAttribute("aria-label");

      quickNav.hidden = sidebarVisible;
      if (backdrop) backdrop.hidden = true;

      hideBtn.setAttribute("aria-expanded", String(sidebarVisible));
      hideBtn.setAttribute("aria-label", "Hide navigation index");
      hideBtn.setAttribute("title", "Hide navigation index");
      showBtn.setAttribute("aria-expanded", String(sidebarVisible));
    } else {
      root.classList.toggle(DRAWER_OPEN_CLASS, drawerOpen);
      document.body.classList.toggle(SCROLL_LOCK_CLASS, drawerOpen);

      sidebar.hidden = !drawerOpen;
      if (drawerOpen) {
        sidebar.setAttribute("role", "dialog");
        sidebar.setAttribute("aria-modal", "true");
        sidebar.setAttribute("aria-label", "Developer documentation index");
      } else {
        sidebar.removeAttribute("role");
        sidebar.removeAttribute("aria-modal");
        sidebar.removeAttribute("aria-label");
      }

      quickNav.hidden = false;
      if (backdrop) backdrop.hidden = !drawerOpen;

      hideBtn.setAttribute("aria-expanded", String(drawerOpen));
      hideBtn.setAttribute("aria-label", "Close navigation index");
      hideBtn.setAttribute("title", "Close navigation index");
      showBtn.setAttribute("aria-expanded", String(drawerOpen));
    }
  }

  function setDesktopCollapsed(collapsed) {
    isCollapsedDesktop = collapsed;
    writeCollapsedPreference(collapsed);
    syncState();
    (collapsed ? showBtn : hideBtn).focus();
  }

  function setDrawerOpen(open, restoreFocus) {
    if (isDesktop()) return;

    drawerOpen = open;
    syncState();

    if (open) {
      hideBtn.focus();
    } else if (restoreFocus) {
      showBtn.focus();
    }
  }

  hideBtn.addEventListener("click", function () {
    if (isDesktop()) {
      setDesktopCollapsed(true);
    } else {
      setDrawerOpen(false, true);
    }
  });

  showBtn.addEventListener("click", function () {
    if (isDesktop()) {
      setDesktopCollapsed(false);
    } else {
      setDrawerOpen(true, false);
    }
  });

  if (backdrop) {
    backdrop.addEventListener("click", function () {
      if (drawerOpen) {
        setDrawerOpen(false, true);
      }
    });
  }

  // Close drawer when clicking an in-page anchor link inside the drawer
  sidebar.addEventListener("click", function (event) {
    if (!drawerOpen) return;
    var link = event.target.closest("a[href]");
    if (!link) return;
    var href = link.getAttribute("href");
    if (href && href.charAt(0) === "#") {
      setDrawerOpen(false, false);
    }
  });

  document.addEventListener("keydown", function (event) {
    if (!drawerOpen) return;

    if (event.key === "Escape") {
      event.preventDefault();
      setDrawerOpen(false, true);
      return;
    }

    if (event.key === "Tab") {
      var focusable = [].slice
        .call(sidebar.querySelectorAll(FOCUSABLE_SELECTOR))
        .filter(function (el) {
          return el.offsetParent !== null;
        });

      if (focusable.length === 0) return;

      var first = focusable[0];
      var last = focusable[focusable.length - 1];

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });

  desktopMql.addEventListener("change", function () {
    var wasDrawerOpen = drawerOpen;
    syncState();
    if (
      wasDrawerOpen &&
      isDesktop() &&
      isCollapsedDesktop &&
      sidebar.contains(document.activeElement)
    ) {
      showBtn.focus();
    }
  });

  // Sync state when restored from browser back/forward cache
  window.addEventListener("pageshow", function () {
    isCollapsedDesktop = readCollapsedPreference();
    drawerOpen = false;
    syncState();
  });

  syncState();
})();
