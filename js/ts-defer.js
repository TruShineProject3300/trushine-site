/*
 * Load third-party tags after the first paint.
 * GTM stays the same container (GTM-NQMGW4B). dataLayer events queued
 * before GTM loads are still processed when the container starts.
 * The LeadConnector chat widget and msgsndr tracking load on the same delay.
 */
(function () {
  "use strict";
  if (window.__tsDeferInit) return;
  window.__tsDeferInit = true;

  var GTM_ID = "GTM-NQMGW4B";
  var started = false;

  function loadGtm() {
    if (window.__tsGtmLoaded) return;
    window.__tsGtmLoaded = true;
    window.dataLayer = window.dataLayer || [];
    window.dataLayer.push({ "gtm.start": new Date().getTime(), event: "gtm.js" });
    var script = document.createElement("script");
    script.async = true;
    script.src = "https://www.googletagmanager.com/gtm.js?id=" + GTM_ID;
    (document.head || document.documentElement).appendChild(script);
  }

  function loadMarked(selector, build) {
    var nodes = document.querySelectorAll(selector);
    for (var i = 0; i < nodes.length; i++) {
      if (nodes[i].getAttribute("data-ts-loaded") === "1") continue;
      nodes[i].setAttribute("data-ts-loaded", "1");
      build(nodes[i]);
    }
  }

  function loadChat(marker) {
    var script = document.createElement("script");
    script.src = "https://beta.leadconnectorhq.com/loader.js";
    script.async = true;
    var resources = marker.getAttribute("data-resources-url");
    var widget = marker.getAttribute("data-widget-id");
    if (resources) script.setAttribute("data-resources-url", resources);
    if (widget) script.setAttribute("data-widget-id", widget);
    document.body.appendChild(script);
  }

  function loadTracking(marker) {
    var script = document.createElement("script");
    script.src = "https://link.msgsndr.com/js/external-tracking.js";
    script.async = true;
    var id = marker.getAttribute("data-tracking-id");
    if (id) script.setAttribute("data-tracking-id", id);
    document.body.appendChild(script);
  }

  function start() {
    if (started) return;
    started = true;
    loadGtm();
    loadMarked("script[data-ts-defer-chat]", loadChat);
    loadMarked("script[data-ts-defer-tracking]", loadTracking);
  }

  function schedule() {
    if ("requestIdleCallback" in window) {
      window.requestIdleCallback(start, { timeout: 2200 });
    } else {
      window.setTimeout(start, 1);
    }
  }

  if (document.readyState === "complete") schedule();
  else window.addEventListener("load", schedule);
})();
