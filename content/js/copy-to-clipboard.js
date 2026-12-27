$(function () {
  "use strict";

  var CMD_RX = /^\$ (\S[^\\\n]*(\\\n(?!\$ )[^\\\n]*)*)(?=\n|$)/gm;
  var LINE_CONTINUATION_RX = /( ) *\\\n *|\\\n( ?) */g;
  var TRAILING_SPACE_RX = / +$/gm;

  var config = (document.getElementById("site-script") || { dataset: {} })
    .dataset;
  var uiRootPath = config.uiRootPath == null ? "." : config.uiRootPath;
  var svgAs = config.svgAs;
  var supportsCopy = window.navigator.clipboard;

  var liveRegion;
  var liveRegionAnnounceTimer;
  var liveRegionClearTimer;

  function getLiveRegion() {
    if (!liveRegion) {
      liveRegion = document.createElement("span");
      liveRegion.className = "ctc-live-region";
      liveRegion.setAttribute("role", "status");
      liveRegion.setAttribute("aria-live", "polite");
      document.body.appendChild(liveRegion);
    }
    return liveRegion;
  }

  if (supportsCopy) {
    getLiveRegion();
  }

  [].slice
    .call(
      document.querySelectorAll(".ctc pre.highlight, .ctc .literalblock pre")
    )
    .forEach(function (pre) {
      var code, language, lang, copy, toast, toolbox, wrapper;
      if (pre.classList.contains("highlight")) {
        code = pre.querySelector("code");
        if (!code) return;
        if ((language = code.dataset.lang) && language !== "console") {
          (lang = document.createElement("span")).className = "source-lang";
          lang.appendChild(document.createTextNode(language));
        }
      } else if (pre.innerText.startsWith("$ ")) {
        var block = pre.parentNode.parentNode;
        block.classList.remove("literalblock");
        block.classList.add("listingblock");
        pre.classList.add("highlightjs", "highlight");
        (code = document.createElement("code")).className =
          "language-console hljs";
        code.dataset.lang = "console";
        while (pre.firstChild) {
          code.appendChild(pre.firstChild);
        }
        pre.appendChild(code);
      } else {
        return;
      }
      (toolbox = document.createElement("div")).className = "source-toolbox";
      if (lang) toolbox.appendChild(lang);
      if (supportsCopy) {
        (wrapper = document.createElement("span")).className = "copy-wrapper";
        (copy = document.createElement("button")).className = "copy-button";
        copy.type = "button";
        copy.setAttribute("title", "Copy to clipboard");
        copy.setAttribute("aria-label", "Copy to clipboard");
        if (svgAs === "svg") {
          var svg = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "svg"
          );
          svg.setAttribute("class", "copy-icon");
          svg.setAttribute("aria-hidden", "true");
          var use = document.createElementNS(
            "http://www.w3.org/2000/svg",
            "use"
          );
          use.setAttribute(
            "href",
            uiRootPath + "/img/octicons-16.svg#icon-clippy"
          );
          svg.appendChild(use);
          copy.appendChild(svg);
        } else {
          copy.innerHTML = `<ion-icon size="large" name="copy-outline" class="copy-icon" aria-hidden="true"></ion-icon>`;
        }
        (toast = document.createElement("span")).className = "copy-toast";
        toast.setAttribute("aria-hidden", "true");
        toast.appendChild(document.createTextNode("Copied!"));
        wrapper.appendChild(copy);
        wrapper.appendChild(toast);
        toolbox.appendChild(wrapper);
      }
      pre.parentNode.appendChild(toolbox);
      if (copy)
        copy.addEventListener("click", writeToClipboard.bind(copy, code));
    });

  function extractCommands(text) {
    var cmds = [];
    var m;
    CMD_RX.lastIndex = 0;
    while ((m = CMD_RX.exec(text)))
      cmds.push(m[1].replace(LINE_CONTINUATION_RX, "$1$2"));
    return cmds.join(" && ");
  }

  function writeToClipboard(code) {
    var text = code.innerText.replace(TRAILING_SPACE_RX, "");
    if (code.dataset.lang === "console") {
      var commands = extractCommands(text);
      if (commands) text = commands;
    }
    window.navigator.clipboard.writeText(text).then(
      function () {
        var status = getLiveRegion();
        window.clearTimeout(liveRegionAnnounceTimer);
        window.clearTimeout(liveRegionClearTimer);
        status.textContent = "";
        liveRegionAnnounceTimer = window.setTimeout(function () {
          status.textContent = "Copied to clipboard";
          liveRegionClearTimer = window.setTimeout(function () {
            status.textContent = "";
          }, 1000);
        }, 100);
        this.classList.add("clicked");
        this.offsetHeight; // eslint-disable-line no-unused-expressions
        this.classList.remove("clicked");
      }.bind(this),
      function () {}
    );
  }
});
