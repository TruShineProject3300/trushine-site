/*
 * Mounts the Kitchen Risk Check GoHighLevel form when a live ID is set
 * in js/kitchen-risk-form-ids.js. Otherwise the page's own fallback form
 * stays in place.
 */
(function () {
  "use strict";
  var mount = document.getElementById("kr-form-mount");
  var ids = window.TRUSHINE_KR_FORM_IDS || {};
  var lang;
  var id;
  var iframe;
  var script;
  var name;
  var title;
  if (!mount) return;
  lang = mount.getAttribute("data-lang") === "es" ? "es" : "en";
  id = String(ids[lang] || "").trim();
  if (!/^[A-Za-z0-9]{15,32}$/.test(id)) return;
  name = lang === "es" ? "LM Kitchen Risk Check ES" : "LM Kitchen Risk Check EN";
  title = lang === "es" ? "Reciba su lista gratuita" : "Get your free checklist";
  iframe = document.createElement("iframe");
  iframe.src = "https://api.leadconnectorhq.com/widget/form/" + id;
  try {
    if (window.tsTrack && typeof window.tsTrack.attribution === "function") {
      var attrs = window.tsTrack.attribution();
      var url = new URL(iframe.src);
      var key;
      for (key in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, key) && attrs[key]) url.searchParams.set(key, attrs[key]);
      }
      iframe.src = url.toString();
    }
  } catch (err) {}
  iframe.style.cssText = "width:100%;height:884px;border:none;background:transparent;position:relative;z-index:1";
  iframe.id = "inline-" + id;
  iframe.setAttribute("data-layout", "{'id':'INLINE'}");
  iframe.setAttribute("data-trigger-type", "alwaysShow");
  iframe.setAttribute("data-activation-type", "alwaysActivated");
  iframe.setAttribute("data-deactivation-type", "neverDeactivate");
  iframe.setAttribute("data-form-name", name);
  iframe.setAttribute("data-height", "884");
  iframe.setAttribute("data-layout-iframe-id", iframe.id);
  iframe.setAttribute("data-form-id", id);
  iframe.title = title;
  function mountForm() {
    mount.className = "kr-embed";
    mount.textContent = "";
    mount.appendChild(iframe);
    script = document.createElement("script");
    script.src = "https://link.msgsndr.com/js/form_embed.js";
    mount.appendChild(script);
  }
  function startMount() {
    if (!("IntersectionObserver" in window)) {
      mountForm();
      return;
    }
    var observer = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        mountForm();
        observer.disconnect();
      });
    }, { rootMargin: "200px 0px" });
    observer.observe(mount);
  }
  if (document.readyState === "complete") startMount();
  else window.addEventListener("load", startMount);
})();
