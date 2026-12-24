/*
 * Holiday hours banner for public TruShine pages.
 * Shows a green bar above the existing header through the holidays,
 * then removes itself at 12:00 AM America/New_York on Monday, Jan 4, 2027.
 * Safe to load more than once.
 */
(function () {
  "use strict";

  var BANNER_ID = "ts-holiday-banner";
  var STYLE_ID = "ts-holiday-banner-style";
  var OFFSET_ATTR = "data-ts-holiday-top";
  var HIDE_AT_MS = Date.UTC(2027, 0, 4, 5, 0, 0); // 2027-01-04 00:00 America/New_York (EST, UTC-5)

  if (window.__tsHolidayBannerInit) return;
  window.__tsHolidayBannerInit = true;

  function isPastHideTime() {
    try {
      var parts = new Intl.DateTimeFormat("en-US", {
        timeZone: "America/New_York",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        hourCycle: "h23"
      }).formatToParts(new Date());
      var map = {};
      for (var i = 0; i < parts.length; i++) {
        map[parts[i].type] = parts[i].value;
      }
      var stamp =
        map.year +
        map.month +
        map.day +
        map.hour +
        map.minute +
        map.second;
      return stamp >= "20270104000000";
    } catch (err) {
      return Date.now() >= HIDE_AT_MS;
    }
  }

  function injectStyles() {
    if (document.getElementById(STYLE_ID)) return;
    var style = document.createElement("style");
    style.id = STYLE_ID;
    style.textContent =
      "#" +
      BANNER_ID +
      "{position:sticky;top:0;z-index:120;background:#0f4d2a;color:#fff;" +
      "text-align:center;font-family:'DM Sans',system-ui,-apple-system,sans-serif;" +
      "font-size:13px;font-weight:600;line-height:1.45;padding:10px 16px;" +
      "box-sizing:border-box;width:100%}" +
      "#" +
      BANNER_ID +
      " p{margin:0;color:#fff}" +
      "#" +
      BANNER_ID +
      " .ts-holiday-line{display:block}" +
      "@media(max-width:720px){#" +
      BANNER_ID +
      "{font-size:13px;padding:10px 14px;line-height:1.4}}";
    (document.head || document.documentElement).appendChild(style);
  }

  function bannerHeight() {
    var banner = document.getElementById(BANNER_ID);
    return banner ? Math.ceil(banner.getBoundingClientRect().height) : 0;
  }

  function shouldOffset(el, cs) {
    if (!el || el.id === BANNER_ID) return false;
    if (cs.position !== "fixed" && cs.position !== "sticky") return false;
    if (el.hasAttribute(OFFSET_ATTR)) return true;
    if (cs.top === "auto") return false;
    var topPx = parseFloat(cs.top);
    if (isNaN(topPx) || Math.abs(topPx) > 1) return false;
    var bottomPx = cs.bottom === "auto" ? NaN : parseFloat(cs.bottom);
    var rect = el.getBoundingClientRect();
    if (!isNaN(bottomPx) && Math.abs(bottomPx) <= 1 && rect.height > window.innerHeight * 0.5) {
      return false;
    }
    return true;
  }

  function applyOffsets() {
    var height = bannerHeight();
    if (!height || !document.body) return;
    var nodes = document.body.querySelectorAll("*");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var cs = window.getComputedStyle(el);
      if (!shouldOffset(el, cs)) continue;
      if (!el.hasAttribute(OFFSET_ATTR)) {
        el.setAttribute(OFFSET_ATTR, el.style.top || "");
      }
      el.style.top = height + "px";
    }
  }

  function clearOffsets() {
    var nodes = document.querySelectorAll("[" + OFFSET_ATTR + "]");
    for (var i = 0; i < nodes.length; i++) {
      var el = nodes[i];
      var original = el.getAttribute(OFFSET_ATTR);
      if (original) el.style.top = original;
      else el.style.removeProperty("top");
      el.removeAttribute(OFFSET_ATTR);
    }
  }

  function removeBanner() {
    var banner = document.getElementById(BANNER_ID);
    if (banner && banner.parentNode) banner.parentNode.removeChild(banner);
    var style = document.getElementById(STYLE_ID);
    if (style && style.parentNode) style.parentNode.removeChild(style);
    clearOffsets();
    if (window.__tsHolidayBannerResize) {
      window.removeEventListener("resize", window.__tsHolidayBannerResize);
      window.__tsHolidayBannerResize = null;
    }
  }

  function scheduleHide() {
    var wait = HIDE_AT_MS - Date.now();
    if (wait <= 0) {
      removeBanner();
      return;
    }
    if (wait < 2147483647) {
      window.setTimeout(function () {
        if (isPastHideTime()) removeBanner();
      }, wait + 250);
    }
  }

  function mount() {
    if (isPastHideTime()) return;
    if (!document.body) return;
    if (document.getElementById(BANNER_ID)) {
      applyOffsets();
      return;
    }

    injectStyles();

    var banner = document.createElement("div");
    banner.id = BANNER_ID;
    banner.setAttribute("role", "status");
    banner.innerHTML =
      "<p><span class=\"ts-holiday-line\">🎄 Holiday Hours: Thu 12/24 open until 3:00 PM · Fri 12/25 closed · Reopen Mon 12/28 · Thu 12/31 normal hours · Fri 1/1 closed.</span>" +
      "<span class=\"ts-holiday-line\">Operations line and 24/7 emergency services available. Merry Christmas!</span></p>";

    document.body.insertBefore(banner, document.body.firstChild);
    applyOffsets();

    window.__tsHolidayBannerResize = function () {
      applyOffsets();
    };
    window.addEventListener("resize", window.__tsHolidayBannerResize);

    if (window.ResizeObserver) {
      try {
        var observer = new ResizeObserver(function () {
          applyOffsets();
        });
        observer.observe(banner);
      } catch (err) {}
    }

    scheduleHide();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mount);
  } else {
    mount();
  }
})();
