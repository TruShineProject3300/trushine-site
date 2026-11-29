/*
 * Google reviews link. Renders nothing until a real Google Business
 * Profile review link is pasted below (Reviews & Local SEO owns these).
 * Use the "Ask for reviews" share link from the Business Profile, for
 * example https://g.page/r/XXXXXXXX/review. Never add a star rating or a
 * review count here: Google shows those itself, and a copied number goes
 * stale and becomes an unverified claim.
 */
(function () {
  "use strict";
  var REVIEW_LINKS = {
    atl: "",
    car: ""
  };
  try {
    var nodes = document.querySelectorAll("[data-ts-reviews]");
    var i, el, key, url, a;
    for (i = 0; i < nodes.length; i++) {
      el = nodes[i];
      key = el.getAttribute("data-ts-reviews");
      url = REVIEW_LINKS[key] || "";
      if (!/^https:\/\/(g\.page|www\.google\.com|maps\.app\.goo\.gl|search\.google\.com)\//.test(url)) continue;
      a = document.createElement("a");
      a.href = url;
      a.target = "_blank";
      a.rel = "noopener";
      a.className = "ts-reviews-link";
      a.textContent = "Read what kitchen operators say about us on Google";
      el.appendChild(a);
      el.hidden = false;
    }
  } catch (err) {}
})();
