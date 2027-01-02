/*
 * TruShine site tracking. Loaded with defer on pages that embed a
 * GoHighLevel form or the LeadConnector chat widget, and on pages
 * with the mobile Call Now button.
 *
 * NO PII: never push a name, email, phone number, or message text to
 * dataLayer. utm_* and gclid are stored for GHL hidden-field prefill
 * only. They are not pushed to dataLayer. The custom HTML lead forms send
 * their fields to this site's own /api/ghl-lead (see the lead submit block
 * near the end of this file), never to dataLayer. Every GHL form iframe also
 * gets lead_page_path, lead_page_url, lead_page_type and lead_branch
 * so GHL can record and tag the page a lead came from.
 *
 * Form success (read from the production form app
 * https://stcdn.leadconnectorhq.com/_preview/cuexcqRf.js on 2026-10-28,
 * the script the live api.leadconnectorhq.com form iframe loads):
 * after submitRequest resolves, helper gd posts two parent messages:
 *   ["set-sticky-contacts", "_ud", JSON.stringify(contact), locationId, fingerprint]
 *   ["set-sticky-contacts", "embedded_iframe_<iframeId>", iframeId, locationId, fingerprint]
 * The embedded_iframe_ message is sent only on that success path.
 * The sticky-sync helper P1 posts only the _ud message, and that JSON
 * holds contact fields. isConfirmedGhlFormSuccess accepts ONLY the
 * embedded_iframe_ message and never reads the _ud JSON.
 * This was confirmed by reading the bundle, not by submitting a live
 * form. ?ts_debug=1 logs message shape (contact values redacted).
 *
 * Chat: beta.leadconnectorhq.com/chat-widget/p-bf4c51ad.entry.js
 * dispatches window event "lc-widget-opened" from postOpenWidget when
 * the bubble opens. That is chat_start. The same bundle sets an
 * internal requestState to COMPLETED after a successful widget submit
 * and does not dispatch a parent event or postMessage for the captured
 * phone or email. chat_lead is not emitted. Configure that inside GHL.
 */
(function () {
  "use strict";
  try {
    if (!document.querySelector('script[src="/js/holiday-banner.js"]')) {
      var holidayBanner = document.createElement("script");
      holidayBanner.src = "/js/holiday-banner.js";
      holidayBanner.defer = true;
      (document.head || document.documentElement).appendChild(holidayBanner);
    }
  } catch (err) {}
})();
(function () {
  "use strict";
  try {
    var UTM_KEYS = ["utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid"];
    var STORE_KEY = "ts_ft_v1";
    var MAX_AGE = 90 * 24 * 60 * 60 * 1000;
    var recentSubmit = Object.create(null);
    var lastChatStart = 0;
    var debug = false;
    try {
      debug = /(?:^|[?&])ts_debug=1(?:&|$)/.test(window.location.search);
    } catch (err) {
      debug = false;
    }

    function pageBranch() {
      try {
        var dl = window.dataLayer || [];
        var i;
        for (i = dl.length - 1; i >= 0; i--) {
          if (dl[i] && (dl[i].branch === "atl-001" || dl[i].branch === "car-001")) {
            return dl[i].branch;
          }
        }
      } catch (err) {}
      return "atl-001";
    }

    function pushEvent(payload) {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push(payload);
    }

    /*
     * Custom HTML form submits.
     * Widget form URLs (api.leadconnectorhq.com/widget/form/...) did not
     * return Access-Control-Allow-Origin on OPTIONS or GET for
     * Origin https://trushineservice.com (checked 2026-10-28, no lead
     * posted). Those calls stay mode no-cors so lead delivery is unchanged.
     * A push after that promise resolves is a sent signal, not a confirmed
     * server success. lead_confirm is "opaque".
     * The webhook URL (services.leadconnectorhq.com/hooks/...) answered
     * OPTIONS with Access-Control-Allow-Origin: *. Those calls already use
     * cors. Callers pass lead_confirm "http-ok" only when response.ok.
     * guard is a dedupe key only. It is never pushed. No PII is pushed.
     */
    var recentCustom = Object.create(null);
    function formSubmit(opts) {
      try {
        var formId;
        var leadConfirm;
        var guard;
        var now;
        if (!opts || typeof opts !== "object") return;
        formId = typeof opts.form_id === "string" ? opts.form_id : "";
        if (!/^[A-Za-z0-9_-]{1,64}$/.test(formId)) return;
        leadConfirm = opts.lead_confirm === "http-ok" ? "http-ok" : "opaque";
        guard = typeof opts.guard === "string" && /^[a-z0-9-]{1,40}$/.test(opts.guard) ? opts.guard : "form";
        now = Date.now();
        guard = formId + "|" + guard + "|" + leadConfirm;
        if (recentCustom[guard] && now - recentCustom[guard] < 4000) return;
        recentCustom[guard] = now;
        pushEvent({
          event: "ghl_form_submit",
          form_id: formId,
          branch: pageBranch(),
          lead_channel: "web-form",
          lead_confirm: leadConfirm
        });
        pushEvent({
          event: "generate_lead",
          form_id: formId,
          branch: pageBranch(),
          lead_channel: "web-form",
          lead_confirm: leadConfirm
        });
      } catch (err) {}
    }
    window.tsTrack = { formSubmit: formSubmit };

    function allowedOrigin(origin) {
      var host;
      var roots = ["leadconnectorhq.com", "msgsndr.com", "trushineservice.com"];
      var i;
      if (!origin) return false;
      try {
        host = new URL(origin).hostname.toLowerCase();
      } catch (err) {
        return false;
      }
      for (i = 0; i < roots.length; i++) {
        if (host === roots[i] || host.slice(-(roots[i].length + 1)) === "." + roots[i]) return true;
      }
      return false;
    }

    /* Confirmed GHL form success. See file header. */
    function isConfirmedGhlFormSuccess(data) {
      var key;
      if (!data || Object.prototype.toString.call(data) !== "[object Array]") return false;
      if (data[0] !== "set-sticky-contacts") return false;
      key = data[1];
      return typeof key === "string" && key.indexOf("embedded_iframe_") === 0;
    }

    function formIdFromSource(source) {
      var frames;
      var i;
      var id;
      var src;
      var match;
      if (!source) return "";
      try {
        frames = document.querySelectorAll("iframe");
      } catch (err) {
        return "";
      }
      for (i = 0; i < frames.length; i++) {
        try {
          if (frames[i].contentWindow !== source) continue;
          id = frames[i].getAttribute("data-form-id") || "";
          if (id) return id;
          src = frames[i].getAttribute("src") || "";
          match = src.match(/\/widget\/form\/([A-Za-z0-9]+)/);
          return match ? match[1] : "";
        } catch (err) {}
      }
      return "";
    }

    function debugShape(data) {
      var key;
      var second;
      var parsed;
      if (Object.prototype.toString.call(data) === "[object Array]") {
        second = data[2];
        if (data[1] === "_ud" && typeof second === "string") {
          try {
            parsed = JSON.parse(second);
            return {
              kind: "array",
              action: data[0],
              key: data[1],
              payload: "redacted",
              keys: parsed && typeof parsed === "object" ? Object.keys(parsed) : []
            };
          } catch (err) {
            return { kind: "array", action: data[0], key: data[1], payload: "redacted-unparsed" };
          }
        }
        return {
          kind: "array",
          action: data[0],
          key: data[1],
          secondType: typeof second,
          second: typeof second === "string" && second.length < 80 ? second : undefined
        };
      }
      if (data && typeof data === "object") {
        key = [];
        try { key = Object.keys(data).slice(0, 12); } catch (err) {}
        return { kind: "object", keys: key };
      }
      return { kind: typeof data, value: typeof data === "string" ? String(data).slice(0, 80) : undefined };
    }

    function onMessage(event) {
      var formId;
      var now;
      try {
        if (!allowedOrigin(event.origin)) return;
        if (debug) {
          console.log("[ts-tracking] iframe message", event.origin, debugShape(event.data));
        }
        if (!isConfirmedGhlFormSuccess(event.data)) return;
        formId = formIdFromSource(event.source) || "unknown";
        now = Date.now();
        if (recentSubmit[formId] && now - recentSubmit[formId] < 5000) return;
        recentSubmit[formId] = now;
        pushEvent({
          event: "ghl_form_submit",
          form_id: formId,
          branch: pageBranch(),
          lead_channel: "web-form"
        });
        pushEvent({
          event: "generate_lead",
          form_id: formId,
          branch: pageBranch(),
          lead_channel: "web-form"
        });
      } catch (err) {}
    }

    function linkLocation(anchor) {
      try {
        if (anchor.closest("[data-track='sticky-call'], .ts-sticky-call")) return "sticky";
        if (anchor.closest("header, nav, .nav, .nv, .mob, .mob-call, .mob-bar, .header, .nav-r, .nv-r")) return "header";
      } catch (err) {}
      return "body";
    }

    function onClick(event) {
      var anchor;
      try {
        anchor = event.target && event.target.closest ? event.target.closest("a[href^='tel:']") : null;
        if (!anchor) return;
        pushEvent({
          event: "phone_click",
          branch: pageBranch(),
          link_location: linkLocation(anchor)
        });
      } catch (err) {}
    }

    function onChatOpen() {
      var now;
      try {
        now = Date.now();
        if (now - lastChatStart < 800) return;
        lastChatStart = now;
        if (debug) console.log("[ts-tracking] lc-widget-opened");
        pushEvent({
          event: "chat_start",
          branch: pageBranch(),
          lead_channel: "chat"
        });
      } catch (err) {}
    }

    function cleanParam(value) {
      if (typeof value !== "string") return "";
      value = value.replace(/[\u0000-\u001f\u007f]/g, "").trim();
      if (value.length > 200) value = value.slice(0, 200);
      return value;
    }

    function readCookie(name) {
      var parts;
      var i;
      var bit;
      try {
        parts = document.cookie ? document.cookie.split("; ") : [];
        for (i = 0; i < parts.length; i++) {
          bit = parts[i];
          if (bit.indexOf(name + "=") === 0) return decodeURIComponent(bit.slice(name.length + 1));
        }
      } catch (err) {}
      return "";
    }

    function readTouch() {
      var raw = "";
      var obj;
      try { raw = window.localStorage.getItem(STORE_KEY) || ""; } catch (err) {}
      if (!raw) raw = readCookie(STORE_KEY);
      if (!raw) return null;
      try {
        obj = JSON.parse(raw);
      } catch (err) {
        return null;
      }
      if (!obj || !obj.t || Date.now() - obj.t > MAX_AGE) return null;
      return obj;
    }

    function writeTouch(obj) {
      var raw = JSON.stringify(obj);
      var exp;
      var secure = "";
      try { window.localStorage.setItem(STORE_KEY, raw); } catch (err) {}
      try {
        exp = new Date(Date.now() + MAX_AGE).toUTCString();
        if (window.location.protocol === "https:") secure = "; Secure";
        document.cookie = STORE_KEY + "=" + encodeURIComponent(raw) + "; expires=" + exp + "; path=/; SameSite=Lax" + secure;
      } catch (err) {}
    }

    function captureTouch() {
      var existing;
      var params;
      var data;
      var i;
      var value;
      var found = false;
      try {
        existing = readTouch();
        if (existing) return existing;
        params = new URLSearchParams(window.location.search);
        data = { t: Date.now(), landing_page: window.location.pathname || "/" };
        for (i = 0; i < UTM_KEYS.length; i++) {
          value = cleanParam(params.get(UTM_KEYS[i]) || "");
          if (value) {
            data[UTM_KEYS[i]] = value;
            found = true;
          }
        }
        try {
          if (document.referrer) data.referrer = cleanParam(document.referrer);
        } catch (err) {}
        writeTouch(data);
        return data;
      } catch (err) {
        return null;
      }
    }

    /*
     * Lead page attribution for GHL. Every GHL form iframe gets the page it
     * sits on, so GHL hidden fields can store it and a workflow can tag it.
     * Query keys (must match the hidden field query keys in GHL):
     *   lead_page_path, lead_page_url, lead_page_type, lead_branch,
     *   utm_* and gclid from this visit (when present),
     *   ft_utm_* / ft_gclid and landing_page from the stored first touch.
     * No PII. Existing params on the src always win, so pages that build
     * their own src (for example /assessment) are not overwritten.
     */
    function pageType(path) {
      var p = String(path || "/").replace(/\.html$/, "").replace(/\/+$/, "");
      var seg;
      if (p === "" || p === "/index") return "home";
      p = p.replace(/^\//, "");
      if (p === "kitchen-risk-check" || p === "kitchen-risk-check/thank-you" || p === "es/kitchen-risk-check" || p === "es/kitchen-risk-check/thank-you") return "lead-magnet";
      seg = p.split("/")[0];
      if (seg === "assessment") return "assessment";
      if (seg === "blog" || /^blog_/.test(seg)) return "blog";
      if (seg === "solutions" || seg === "services") return "service";
      if (seg === "industries") return "industry";
      if (seg === "locations") return "city";
      if (/^hood-cleaning-/.test(seg) || /^kitchen-exhaust-cleaning/.test(seg)) return "hood-cleaning";
      if (/^grease-trap-/.test(seg)) return "grease-trap";
      if (/^fire-suppression-/.test(seg)) return "fire-suppression";
      if (/^deep-cleaning-/.test(seg)) return "deep-cleaning";
      if (/^(uco-management-|used-cooking-oil)/.test(seg)) return "uco";
      if (/^drain-jetting-/.test(seg)) return "drain-jetting";
      if (/^(pest-control|janitorial|pressure-washing)/.test(seg)) return "other-service";
      if (seg.indexOf("-") === -1) return "city";
      return "other";
    }

    function pageContext() {
      var ctx = {};
      var params;
      var i;
      var value;
      try {
        ctx.lead_page_path = cleanParam(window.location.pathname || "/");
        ctx.lead_page_url = cleanParam(window.location.origin + (window.location.pathname || "/"));
        ctx.lead_page_type = pageType(window.location.pathname);
        ctx.lead_branch = pageBranch();
        params = new URLSearchParams(window.location.search);
        for (i = 0; i < UTM_KEYS.length; i++) {
          value = cleanParam(params.get(UTM_KEYS[i]) || "");
          if (value) ctx[UTM_KEYS[i]] = value;
        }
      } catch (err) {}
      return ctx;
    }

    function formParams(touch) {
      var out = pageContext();
      var i;
      if (touch) {
        for (i = 0; i < UTM_KEYS.length; i++) {
          if (touch[UTM_KEYS[i]]) {
            out["ft_" + UTM_KEYS[i]] = touch[UTM_KEYS[i]];
            if (!out[UTM_KEYS[i]]) out[UTM_KEYS[i]] = touch[UTM_KEYS[i]];
          }
        }
        if (touch.landing_page) out.landing_page = touch.landing_page;
        if (touch.referrer) out.referrer = touch.referrer;
        if (touch.fbclid && !out.fbclid) out.fbclid = touch.fbclid;
      }
      try {
        if (!out.referrer && document.referrer) out.referrer = cleanParam(document.referrer);
      } catch (err) {}
      return out;
    }

    var FORM_SELECTOR = "iframe[src*='leadconnectorhq.com/widget/form'], iframe[src*='msgsndr.com/widget/form'], iframe[data-ts-lazy-src*='leadconnectorhq.com/widget/form'], iframe[data-ts-lazy-src*='msgsndr.com/widget/form']";

    function decorateFrame(frame, extra) {
      var src;
      var lazy;
      var url;
      var k;
      var changed = false;
      try {
        if (!frame) return;
        src = frame.getAttribute("src") || "";
        lazy = frame.getAttribute("data-ts-lazy-src") || "";
        if (!src && !lazy) return;
        if (lazy) {
          url = new URL(lazy, window.location.href);
          for (k in extra) {
            if (Object.prototype.hasOwnProperty.call(extra, k) && extra[k] && !url.searchParams.get(k)) {
              url.searchParams.set(k, String(extra[k]).slice(0, 250));
              changed = true;
            }
          }
          if (changed) frame.setAttribute("data-ts-lazy-src", url.toString());
        }
        if (src) {
          url = new URL(src, window.location.href);
          changed = false;
          for (k in extra) {
            if (Object.prototype.hasOwnProperty.call(extra, k) && extra[k] && !url.searchParams.get(k)) {
              url.searchParams.set(k, String(extra[k]).slice(0, 250));
              changed = true;
            }
          }
          if (changed) frame.setAttribute("src", url.toString());
        }
        frame.setAttribute("data-ts-attr", "1");
      } catch (err) {}
    }

    function decorateForms(touch) {
      var frames;
      var i;
      var extra = formParams(touch);
      try {
        frames = document.querySelectorAll(FORM_SELECTOR);
      } catch (err) {
        return;
      }
      for (i = 0; i < frames.length; i++) decorateFrame(frames[i], extra);
      /* Forms mounted later (for example the /assessment result form). */
      try {
        if (window.MutationObserver) {
          new MutationObserver(function (records) {
            var r;
            var n;
            var node;
            var found;
            for (r = 0; r < records.length; r++) {
              for (n = 0; n < records[r].addedNodes.length; n++) {
                node = records[r].addedNodes[n];
                if (!node || node.nodeType !== 1) continue;
                if (node.matches && node.matches(FORM_SELECTOR)) decorateFrame(node, extra);
                found = node.querySelectorAll ? node.querySelectorAll(FORM_SELECTOR) : [];
                for (i = 0; i < found.length; i++) decorateFrame(found[i], extra);
              }
            }
          }).observe(document.documentElement, { childList: true, subtree: true });
        }
      } catch (err) {}
    }

    /*
     * Lead submit for the custom HTML forms.
     *
     * The old inline handlers (scSubmit, submitForm, ucoSubmit) posted to GHL
     * with mode no-cors or to a webhook URL that does not exist, ignored the
     * result, and always showed the success screen. No contact was created.
     *
     * This block replaces those handlers at load (the inline functions are
     * plain globals that the onclick and onsubmit attributes look up when the
     * visitor clicks, so no page needs editing). Each replacement collects the
     * same fields, posts them as JSON to /api/ghl-lead on this site (a server
     * function that creates the contact in GHL), and shows the success screen
     * only after that call returns HTTP 2xx with success true. On any failure
     * the form stays as it was, the visitor's entries are kept, and a short
     * message with the branch phone number is shown.
     *
     * A handler is only replaced when the page has the elements it needs. If
     * not, the original handler is left alone.
     *
     * window.tsTrack.attribution() returns the 17 attribution keys as a plain
     * object (page path, url, type, branch, utm_*, gclid, ft_* and
     * landing_page). They are sent to /api/ghl-lead with each lead. They are
     * never pushed to dataLayer.
     */
    var LEAD_ENDPOINT = "/api/ghl-lead";
    var LEAD_TIMEOUT_MS = 15000;
    var ATTRIBUTION_KEYS = [
      "lead_page_path", "lead_page_url", "lead_page_type", "lead_branch",
      "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid",
      "ft_utm_source", "ft_utm_medium", "ft_utm_campaign", "ft_utm_term", "ft_utm_content", "ft_gclid", "ft_fbclid",
      "landing_page", "referrer"
    ];
    var PHONE_ATL = { text: "678-751-8871", tel: "+16787518871" };
    var PHONE_CAR = { text: "704-970-7290", tel: "+17049707290" };
    var CAR_STATES = { NC: 1, SC: 1, VA: 1 };
    var ATL_STATES = { GA: 1, AL: 1, TN: 1 };

    function attributionParams() {
      var out = {};
      var src;
      var i;
      var k;
      try {
        src = formParams(readTouch());
        for (i = 0; i < ATTRIBUTION_KEYS.length; i++) {
          k = ATTRIBUTION_KEYS[i];
          if (src && src[k]) out[k] = String(src[k]).slice(0, 250);
        }
      } catch (err) {}
      return out;
    }
    window.tsTrack.attribution = attributionParams;

    function byId(id) {
      return document.getElementById(id);
    }

    function honeypotValue() {
      var el = document.getElementById("ts-company-url");
      return el && typeof el.value === "string" ? el.value.trim() : "";
    }

    function installHoneypot() {
      var hosts;
      var i;
      var input;
      try {
        if (document.getElementById("ts-company-url")) return;
        hosts = document.querySelectorAll("#sc-gate, #ts-form, #ts-step2, #ts-form-wrap, #uco-s2, form");
        if (!hosts.length) return;
        input = document.createElement("input");
        input.type = "text";
        input.id = "ts-company-url";
        input.name = "ts_company_url";
        input.tabIndex = -1;
        input.autocomplete = "off";
        input.setAttribute("aria-hidden", "true");
        input.style.cssText = "position:absolute;left:-10000px;top:auto;width:1px;height:1px;overflow:hidden";
        (hosts[0].parentNode || document.body).appendChild(input);
      } catch (err) {}
    }

    function fieldValue(id) {
      var el = byId(id);
      return el && typeof el.value === "string" ? el.value.trim() : "";
    }

    function branchPhone(stateText) {
      var st = String(stateText || "").trim().toUpperCase();
      if (CAR_STATES[st]) return PHONE_CAR;
      if (ATL_STATES[st]) return PHONE_ATL;
      return pageBranch() === "car-001" ? PHONE_CAR : PHONE_ATL;
    }

    function clearLeadError(host) {
      var old = host && host.querySelector ? host.querySelector(".ts-lead-error") : null;
      if (old && old.parentNode) old.parentNode.removeChild(old);
    }

    function showLeadError(host, stateText) {
      var phone = branchPhone(stateText);
      var box;
      var link;
      if (!host) return;
      clearLeadError(host);
      box = document.createElement("div");
      box.className = "ts-lead-error";
      box.setAttribute("role", "alert");
      box.style.cssText = "margin-top:12px;padding:12px 14px;border-radius:8px;background:rgba(229,57,53,.12);border:1px solid rgba(229,57,53,.45);color:#ff8a80;font-size:13px;line-height:1.5;text-align:left";
      box.appendChild(document.createTextNode("We could not send your request. Your entries are still here, so please try again, or call us at "));
      link = document.createElement("a");
      link.href = "tel:" + phone.tel;
      link.textContent = phone.text;
      link.style.cssText = "color:inherit;font-weight:700;text-decoration:underline";
      box.appendChild(link);
      box.appendChild(document.createTextNode("."));
      host.appendChild(box);
    }

    function setBusy(btn, busy, label) {
      if (!btn) return;
      try {
        if (busy) {
          if (btn.getAttribute("data-ts-label") === null) btn.setAttribute("data-ts-label", btn.textContent);
          btn.textContent = label || "Sending...";
          btn.disabled = true;
        } else {
          if (btn.getAttribute("data-ts-label") !== null) btn.textContent = btn.getAttribute("data-ts-label");
          btn.removeAttribute("data-ts-label");
          btn.disabled = false;
        }
      } catch (err) {}
    }

    // Resolves { ok: true } only for an HTTP 2xx response whose JSON body has
    // success true. Anything else (4xx, 5xx, bad JSON, network error,
    // timeout) resolves { ok: false }.
    function sendLead(payload) {
      return new Promise(function (resolve) {
        var settled = false;
        var timer;
        var ctrl = null;
        var body = attributionParams();
        var k;
        function finish(ok) {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          resolve({ ok: ok });
        }
        try {
          for (k in payload) {
            if (Object.prototype.hasOwnProperty.call(payload, k) && payload[k] !== "" && payload[k] != null) body[k] = payload[k];
          }
          body.page_url = window.location.href;
          body.ts_company_url = honeypotValue();
          if (typeof fetch !== "function") return finish(false);
          if (typeof AbortController === "function") ctrl = new AbortController();
          timer = setTimeout(function () {
            try { if (ctrl) ctrl.abort(); } catch (err) {}
            finish(false);
          }, LEAD_TIMEOUT_MS);
          fetch(LEAD_ENDPOINT, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
            signal: ctrl ? ctrl.signal : undefined
          }).then(function (res) {
            return res.json().then(
              function (json) { finish(!!(res.ok && json && json.success === true)); },
              function () { finish(false); }
            );
          }).catch(function () { finish(false); });
        } catch (err) {
          finish(false);
        }
      });
    }

    function confirmedTrack(formId, guard) {
      try {
        if (window.tsTrack && window.tsTrack.formSubmit) {
          window.tsTrack.formSubmit({ form_id: formId, lead_confirm: "http-ok", guard: guard });
        }
      } catch (err) {}
    }

    // Reads a form id, or a source label, out of the original handler text so
    // existing GA4 form ids and per page source labels stay the same.
    function fromOriginal(fn, re, fallback) {
      var m;
      try {
        m = re.exec(Function.prototype.toString.call(fn));
        if (m && m[1]) return m[1];
      } catch (err) {}
      return fallback;
    }

    function installHandler(name, build) {
      var original = window[name];
      var handler;
      if (typeof original !== "function" || original.tsLead) return;
      try {
        handler = build(original);
      } catch (err) {
        return;
      }
      if (typeof handler !== "function") return;
      handler.tsLead = true;
      window[name] = handler;
    }

    function installLeadHandlers() {
      var inFlight = false;

      // Compliance scorecard (homepage and city pages): gate form, then results.
      installHandler("scSubmit", function (original) {
        var formId = fromOriginal(original, /widget\/form\/([A-Za-z0-9]{10,40})/, "dPdE5irmCkay76sedBDl");
        return function () {
          var gate = byId("sc-gate");
          var btn;
          var name;
          var biz;
          var email;
          var phone;
          var score = 0;
          var lvl;
          if (!gate || !byId("sc-name") || typeof scQs === "undefined" || typeof scAnswers === "undefined" || typeof scShowResults !== "function") {
            return original.apply(this, arguments);
          }
          if (inFlight) return;
          name = fieldValue("sc-name");
          biz = fieldValue("sc-biz");
          email = fieldValue("sc-email");
          phone = fieldValue("sc-phone");
          if (!name || !biz || !email) {
            alert("Please fill in required fields.");
            return;
          }
          scQs.forEach(function (q) {
            if (scAnswers[q.id]) score += scAnswers[q.id].s;
          });
          lvl = score >= 8 ? "LOW RISK" : score >= 5 ? "MODERATE RISK" : "HIGH RISK";
          btn = gate.querySelector("button[onclick*='scSubmit']");
          inFlight = true;
          clearLeadError(gate);
          setBusy(btn, true, "Sending...");
          sendLead({
            lead_type: "scorecard",
            name: name,
            organization: biz,
            email: email,
            phone: phone,
            source: "Compliance Scorecard",
            notes: "Score: " + score + "/10: " + lvl + " | Biz: " + biz
          }).then(function (r) {
            inFlight = false;
            setBusy(btn, false);
            if (!r.ok) {
              showLeadError(gate, "");
              return;
            }
            confirmedTrack(formId, "scorecard");
            gate.style.display = "none";
            scShowResults(score, name, biz);
          });
        };
      });

      // Two step request form (step 2 submit): #ts-step2 then #ts-success.
      // Single step request forms (form onsubmit): #ts-form then #ts-confirm.
      installHandler("submitForm", function (original) {
        var formId = fromOriginal(original, /(?:widget\/form|webhook-trigger)\/([A-Za-z0-9]{10,40})/, "pGzNpfTaWFi6ikjEWDRq");
        var srcRe = /append\(\s*['"]source['"]\s*,\s*['"]([^'"]{1,100})['"]/;
        var twoStep = !!(byId("ts-step2") && byId("ts-success") && byId("ts-submit-btn"));
        var oneStep = !twoStep && !!(byId("ts-form") && byId("ts-confirm"));
        if (!twoStep && !oneStep) return null;
        return function (ev) {
          var hideEl;
          var showEl;
          var host;
          var btn;
          var wrap;
          var source;
          var stateText;
          var payload;
          if (ev && typeof ev.preventDefault === "function") ev.preventDefault();
          if (inFlight) return;
          if (twoStep) {
            hideEl = byId("ts-step2");
            showEl = byId("ts-success");
            host = hideEl;
            btn = byId("ts-submit-btn");
            wrap = byId("ts-form-wrap");
            source = (wrap && wrap.getAttribute("data-source")) || fromOriginal(original, srcRe, "TruShine Website");
          } else {
            hideEl = byId("ts-form");
            showEl = byId("ts-confirm");
            host = hideEl;
            btn = hideEl.querySelector("button[type='submit'], button:not([type])");
            source = fieldValue("f-source") || "TruShine Website";
          }
          stateText = fieldValue("f-state");
          payload = {
            lead_type: twoStep ? "quote" : (fieldValue("f-industry") ? "industry" : "quote"),
            name: fieldValue("f-name"),
            organization: fieldValue("f-biz"),
            phone: fieldValue("f-phone"),
            email: fieldValue("f-email"),
            address: fieldValue("f-addr"),
            city: fieldValue("f-city"),
            state: stateText,
            service_needed: fieldValue("f-service"),
            industry: fieldValue("f-industry"),
            locations: fieldValue("f-locations"),
            states: fieldValue("f-states"),
            notes: fieldValue("f-details") || fieldValue("f-msg"),
            source: source
          };
          inFlight = true;
          clearLeadError(host);
          setBusy(btn, true, "Sending...");
          sendLead(payload).then(function (r) {
            inFlight = false;
            setBusy(btn, false);
            if (!r.ok) {
              showLeadError(host, stateText);
              return;
            }
            confirmedTrack(formId, twoStep ? "quote" : "webhook");
            hideEl.style.display = "none";
            showEl.style.display = "block";
          });
        };
      });

      // UCO rebate calculator: #uco-s2 (contact step) then #uco-s3 (confirmation).
      installHandler("ucoSubmit", function (original) {
        var formId = fromOriginal(original, /widget\/form\/([A-Za-z0-9]{10,40})/, "pGzNpfTaWFi6ikjEWDRq");
        if (!byId("uco-s2") || !byId("uco-s3") || !byId("uco-name")) return null;
        return function () {
          var step2 = byId("uco-s2");
          var btn = step2.querySelector("button[onclick*='ucoSubmit']");
          var name = fieldValue("uco-name");
          var biz = fieldValue("uco-biz");
          var email = fieldValue("uco-email");
          var phone = fieldValue("uco-phone");
          var slider = byId("fryer-slider");
          var gal = 0;
          if (inFlight) return;
          if (!name || !biz || !email) {
            alert("Please fill in all required fields.");
            return;
          }
          try { gal = Math.round(window.ucoGalMo || 0); } catch (err) {}
          inFlight = true;
          clearLeadError(step2);
          setBusy(btn, true, "Sending...");
          sendLead({
            lead_type: "uco",
            name: name,
            organization: biz,
            email: email,
            phone: phone,
            source: "UCO Rebate Calculator",
            notes: "Fryers: " + (slider ? slider.value : "") + " | UCO: ~" + gal + " gal/mo"
          }).then(function (r) {
            inFlight = false;
            setBusy(btn, false);
            if (!r.ok) {
              showLeadError(step2, "");
              return;
            }
            confirmedTrack(formId, "uco-calculator");
            step2.style.display = "none";
            byId("uco-s3").style.display = "block";
          });
        };
      });
    }

    // The Shine chat (captureLead on about 100 pages) already posts to
    // /api/ghl-lead. Add the attribution keys to that body. Only a POST to this
    // site's /api/ghl-lead with a JSON string body is touched, and keys already
    // in the body are kept. Any error passes the call through unchanged.
    function installChatLeadAttribution() {
      var original = window.fetch;
      var wrapped;
      if (typeof original !== "function" || original.tsLeadWrapped) return;
      wrapped = function (input, init) {
        var args = arguments;
        var parsed;
        var attrs;
        var k;
        var copy;
        var changed = false;
        var chatLead = false;
        try {
          if (typeof input === "string" && init && typeof init.body === "string" &&
              String(init.method || "").toUpperCase() === "POST" &&
              new URL(input, window.location.href).pathname === LEAD_ENDPOINT &&
              new URL(input, window.location.href).origin === window.location.origin) {
            parsed = JSON.parse(init.body);
            if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
              attrs = attributionParams();
              for (k in attrs) {
                if (Object.prototype.hasOwnProperty.call(attrs, k) && !Object.prototype.hasOwnProperty.call(parsed, k)) {
                  parsed[k] = attrs[k];
                  changed = true;
                }
              }
              if (!parsed.lead_type) {
                parsed.lead_type = "chat";
                changed = true;
              }
              chatLead = parsed.lead_type === "chat";
              if (changed) {
                copy = {};
                for (k in init) {
                  if (Object.prototype.hasOwnProperty.call(init, k)) copy[k] = init[k];
                }
                copy.body = JSON.stringify(parsed);
                args = [input, copy];
              }
            }
          }
        } catch (err) {
          args = arguments;
        }
        var result = original.apply(window, args);
        try {
          if (chatLead && result && typeof result.then === "function") {
            result.then(function (res) {
              if (!res || !res.ok) return;
              pushEvent({
                event: "generate_lead",
                branch: pageBranch(),
                lead_channel: "chat"
              });
              pushEvent({
                event: "chat_lead",
                branch: pageBranch(),
                lead_channel: "chat"
              });
            }).catch(function () {});
          }
        } catch (err) {}
        return result;
      };
      wrapped.tsLeadWrapped = true;
      window.fetch = wrapped;
    }

    installHoneypot();
    installLeadHandlers();
    installChatLeadAttribution();

    window.addEventListener("message", onMessage);
    document.addEventListener("click", onClick, true);
    window.addEventListener("lc-widget-opened", onChatOpen);
    decorateForms(captureTouch());
  } catch (err) {}
})();
