// FILE: api/ghl-lead.js
// Creates a contact in the TruShine GoHighLevel (Norcross) sub-account through
// the REST API. Used by the Shine chat capture and, since the lead submit fix,
// by every custom HTML lead form (scorecard, request forms, UCO calculator).
//
// Secrets: the API token is read from the Vercel environment variable
// GHL_API_KEY. The browser never sees it and it is never logged.
// Optional environment variables:
//   GHL_LOCATION_ID    sub-account id, defaults to the Norcross location
//   GHL_API_VERSION    API version header, defaults to 2021-07-28
//
// Response contract (the browser relies on it):
//   200 { success: true }              GHL accepted the lead
//   4xx/5xx { success: false, error }  nothing was created, show an error
//
// A lead is reported as success only after GHL accepted the contact or
// reported the email or phone as an existing duplicate. The caller is
// anonymous, so a duplicate gets the same response as a new contact and the
// existing contact is never written to or identified: anyone could submit a
// customer's email or phone. Lead detail that has no dedicated field
// (service, locations, message, score, page and attribution) is saved as a
// note on newly created contacts, so nothing depends on custom fields existing.
// The 17 attribution keys are written to contact custom fields whose field
// key is contact.<key>, but only when those fields exist in the sub-account.

const GHL_BASE = "https://services.leadconnectorhq.com";
const DEFAULT_LOCATION_ID = "12dIxd020sAq9NLsw2A7";

const ATTRIBUTION_KEYS = [
  "lead_page_path", "lead_page_url", "lead_page_type", "lead_branch",
  "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid", "fbclid",
  "ft_utm_source", "ft_utm_medium", "ft_utm_campaign", "ft_utm_term", "ft_utm_content", "ft_gclid", "ft_fbclid",
  "landing_page", "referrer"
];

const LEAD_TYPES = ["scorecard", "quote", "uco", "industry", "chat"];
const BRANCHES = ["atl-001", "car-001"];
const STATE_BRANCH = { GA: "atl-001", AL: "atl-001", TN: "atl-001", NC: "car-001", SC: "car-001", VA: "car-001" };

const FIELD_CACHE_MS = 5 * 60 * 1000;
let fieldCache = { at: 0, map: null };

export function resetFieldCache() {
  fieldCache = { at: 0, map: null };
}

// Light abuse guard. In-memory, so each serverless instance has its own bucket.
const RATE_LIMIT = 12;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const rateBuckets = new Map();

function clientIp(req) {
  const forwarded = req.headers && req.headers["x-forwarded-for"];
  if (typeof forwarded === "string" && forwarded.trim()) return forwarded.split(",")[0].trim();
  const real = req.headers && req.headers["x-real-ip"];
  if (typeof real === "string" && real.trim()) return real.trim();
  return "unknown";
}

function takeRateToken(ip, now) {
  const bucket = rateBuckets.get(ip);
  if (bucket && now - bucket.start < RATE_WINDOW_MS) {
    if (bucket.count >= RATE_LIMIT) return false;
    bucket.count += 1;
    return true;
  }
  rateBuckets.set(ip, { start: now, count: 1 });
  return true;
}

function clean(value, max) {
  if (value === undefined || value === null) return "";
  if (typeof value !== "string" && typeof value !== "number") return "";
  return String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "").trim().slice(0, max);
}

function normalizePhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10) return "+1" + digits;
  if (digits.length === 11 && digits.charAt(0) === "1") return "+" + digits;
  return digits.length >= 10 ? "+" + digits : "";
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (err) { return null; }
  }
  return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}

function ghlHeaders(apiKey) {
  return {
    "Authorization": "Bearer " + apiKey,
    "Content-Type": "application/json",
    "Accept": "application/json",
    "Version": process.env.GHL_API_VERSION || "2021-07-28"
  };
}

function timeout(ms) {
  return typeof AbortSignal !== "undefined" && AbortSignal.timeout ? AbortSignal.timeout(ms) : undefined;
}

async function readJson(response) {
  try { return await response.json(); } catch (err) { return null; }
}

// Map of attribution key -> custom field id, for fields that exist in GHL.
// Best effort: any failure returns an empty map and the lead is still created.
async function attributionFieldIds(apiKey, locationId) {
  const now = Date.now();
  if (fieldCache.map && now - fieldCache.at < FIELD_CACHE_MS) return fieldCache.map;
  const map = {};
  try {
    const response = await fetch(GHL_BASE + "/locations/" + encodeURIComponent(locationId) + "/customFields?model=contact", {
      method: "GET",
      headers: ghlHeaders(apiKey),
      signal: timeout(4000)
    });
    if (response.ok) {
      const data = await readJson(response);
      const fields = (data && data.customFields) || [];
      for (const field of fields) {
        const key = String(field.fieldKey || "").replace(/^contact\./, "");
        if (field.id && ATTRIBUTION_KEYS.indexOf(key) !== -1) map[key] = field.id;
      }
      fieldCache = { at: now, map };
    } else {
      console.warn("GHL custom field lookup status:", response.status);
    }
  } catch (err) {
    console.warn("GHL custom field lookup failed:", err && err.name);
  }
  return map;
}

function buildNote(lead, attribution) {
  const lines = ["Website lead (" + (lead.leadType || "form") + ")"];
  const add = (label, value) => { if (value) lines.push(label + ": " + value); };
  add("Source", lead.source);
  add("Service", lead.service);
  add("Industry", lead.industry);
  add("Locations", lead.locations);
  add("States", lead.states);
  add("Address", lead.address);
  add("City", [lead.city, lead.state].filter(Boolean).join(", "));
  add("Message", lead.notes);
  add("Page", lead.pageUrl);
  const attr = ATTRIBUTION_KEYS.filter((k) => attribution[k]).map((k) => k + "=" + attribution[k]);
  if (attr.length) lines.push("Attribution: " + attr.join(" | "));
  return lines.join("\n").slice(0, 4000);
}

async function addNote(apiKey, contactId, text) {
  try {
    const response = await fetch(GHL_BASE + "/contacts/" + encodeURIComponent(contactId) + "/notes", {
      method: "POST",
      headers: ghlHeaders(apiKey),
      body: JSON.stringify({ body: text }),
      signal: timeout(4000)
    });
    if (!response.ok) console.warn("GHL note status:", response.status);
  } catch (err) {
    console.warn("GHL note failed:", err && err.name);
  }
}

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");

  if (req.method === "OPTIONS") return res.status(200).end();
  if (req.method !== "POST") return res.status(405).json({ success: false, error: "Method not allowed" });

  if (!takeRateToken(clientIp(req), Date.now())) {
    res.setHeader("Retry-After", String(Math.ceil(RATE_WINDOW_MS / 1000)));
    return res.status(429).json({ success: false, error: "Too many requests" });
  }

  const apiKey = process.env.GHL_API_KEY;
  if (!apiKey) return res.status(500).json({ success: false, error: "GHL API key not configured" });
  const locationId = process.env.GHL_LOCATION_ID || DEFAULT_LOCATION_ID;

  try {
    const body = parseBody(req);
    if (!body) return res.status(400).json({ success: false, error: "Invalid request" });

    // Hidden honeypot. Real visitors leave it empty. A filled value is rejected
    // and no contact is created. Missing is allowed so older clients still work.
    if (clean(body.ts_company_url, 200) || clean(body.company_website, 200)) {
      return res.status(400).json({ success: false, error: "Rejected" });
    }

    // Name: accept a full name or first and last name.
    let firstName = clean(body.first_name, 80);
    let lastName = clean(body.last_name, 80);
    const fullName = clean(body.name, 160);
    if (!firstName && !lastName && fullName) {
      const parts = fullName.split(/\s+/);
      firstName = parts[0] || "";
      lastName = parts.slice(1).join(" ");
    }

    const email = clean(body.email, 200);
    const phone = normalizePhone(body.phone);
    const emailOk = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
    if (email && !emailOk) return res.status(400).json({ success: false, error: "Invalid email" });
    if (!emailOk && !phone) return res.status(400).json({ success: false, error: "An email or phone number is required" });

    const lead = {
      leadType: LEAD_TYPES.indexOf(body.lead_type) !== -1 ? body.lead_type : "",
      source: clean(body.source, 120) || "Shine Chatbot",
      organization: clean(body.organization, 200),
      address: clean(body.address, 200),
      city: clean(body.city, 100),
      state: clean(body.state, 40),
      service: clean(body.service_needed, 200),
      industry: clean(body.industry, 120),
      locations: clean(body.locations, 80),
      states: clean(body.states, 120),
      notes: [clean(body.notes, 1500), clean(body.message, 1500)].filter(Boolean).join(" | "),
      pageUrl: clean(body.page_url, 300)
    };

    const attribution = {};
    for (const key of ATTRIBUTION_KEYS) {
      const value = clean(body[key], 250);
      if (value) attribution[key] = value;
    }

    // Branch: explicit page branch first, then the lead's state.
    const stateCode = lead.state.toUpperCase();
    const branch = BRANCHES.indexOf(attribution.lead_branch) !== -1 ? attribution.lead_branch : (STATE_BRANCH[stateCode] || "");

    const tags = ["website-lead"];
    if (lead.leadType) tags.push("web-" + lead.leadType);
    if (lead.leadType === "chat" || !lead.leadType) tags.push("shine-lead");
    if (branch) tags.push(branch);
    if (/^website-test/i.test(email) || /^test\b/i.test(lead.organization)) tags.push("internal-test");

    const fieldIds = await attributionFieldIds(apiKey, locationId);
    const customFields = [];
    for (const key of Object.keys(fieldIds)) {
      if (attribution[key]) customFields.push({ id: fieldIds[key], field_value: attribution[key] });
    }

    const contact = { locationId, tags, source: lead.source };
    if (firstName) contact.firstName = firstName;
    if (lastName) contact.lastName = lastName;
    if (emailOk) contact.email = email;
    if (phone) contact.phone = phone;
    if (lead.organization) contact.companyName = lead.organization;
    if (lead.address) contact.address1 = lead.address;
    if (lead.city) contact.city = lead.city;
    if (lead.state) contact.state = lead.state;
    if (customFields.length) contact.customFields = customFields;

    const response = await fetch(GHL_BASE + "/contacts/", {
      method: "POST",
      headers: ghlHeaders(apiKey),
      body: JSON.stringify(contact),
      signal: timeout(7000)
    });
    const data = await readJson(response);

    if (response.ok && data && data.contact && data.contact.id) {
      await addNote(apiKey, data.contact.id, buildNote(lead, attribution));
      console.log("GHL contact created:", data.contact.id);
      return res.status(200).json({ success: true });
    }

    // The location refuses duplicates. Nothing proves this caller owns the
    // existing contact, so leave it untouched and answer as for a new lead.
    const message = String((data && (data.message || (data.error && data.error.message))) || "");
    if (response.status === 400 && /duplicate/i.test(message)) {
      console.log("GHL duplicate contact, submission not attached");
      return res.status(200).json({ success: true });
    }

    console.error("GHL contact create failed:", response.status, clean(message, 200));
    return res.status(502).json({ success: false, error: "Could not create contact" });
  } catch (error) {
    console.error("GHL lead creation error:", error && error.name, error && error.message);
    return res.status(500).json({ success: false, error: "Failed to create contact" });
  }
}
