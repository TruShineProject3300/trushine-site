/*
 * Load the GoHighLevel / LeadConnector form iframe only when it is near
 * the viewport (or when the visitor focuses the form area). The embed
 * script is injected at the same time so form height and tracking still run.
 */
(function () {
  "use strict";

  var embedStarted = false;

  function loadEmbedScript() {
    if (embedStarted) return;
    embedStarted = true;
    var script = document.createElement("script");
    script.src = "https://link.msgsndr.com/js/form_embed.js";
    script.async = true;
    document.body.appendChild(script);
  }

  function activate(frame) {
    if (!frame || frame.getAttribute("data-ts-loaded") === "1") return;
    var src = frame.getAttribute("data-ts-lazy-src");
    if (!src) return;
    frame.setAttribute("data-ts-loaded", "1");
    try {
      if (window.tsTrack && typeof window.tsTrack.attribution === "function") {
        var attrs = window.tsTrack.attribution();
        var url = new URL(src, window.location.href);
        var key;
        for (key in attrs) {
          if (Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key] && !url.searchParams.get(key)) {
            url.searchParams.set(key, String(attrs[key]).slice(0, 250));
          }
        }
        src = url.toString();
        frame.setAttribute("data-ts-lazy-src", src);
      }
    } catch (err) {}
    frame.src = src;
    loadEmbedScript();
  }

  function boot() {
    var frames = Array.prototype.slice.call(
      document.querySelectorAll("iframe[data-ts-lazy-src]")
    );
    if (!frames.length) return;
    if (!("IntersectionObserver" in window)) {
      frames.forEach(activate);
      return;
    }
    var observer = new IntersectionObserver(
      function (entries) {
        entries.forEach(function (entry) {
          if (!entry.isIntersecting) return;
          activate(entry.target);
          observer.unobserve(entry.target);
        });
      },
      { rootMargin: "600px 0px" }
    );
    frames.forEach(function (frame) {
      observer.observe(frame);
      var box = frame.parentElement || frame;
      box.addEventListener(
        "pointerdown",
        function () {
          activate(frame);
        },
        { once: true }
      );
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();
