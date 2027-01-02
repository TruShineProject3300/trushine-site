// Tests for api/ghl-lead.js against an in-memory stand-in for the GoHighLevel
// contacts API. Run with: node --test tests/*.test.mjs
import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";

process.env.GHL_API_KEY = "placeholder-api-key";
process.env.GHL_LOCATION_ID = "loc-test";

const { default: handler, resetFieldCache } = await import("../api/ghl-lead.js");

const ON_FILE = { id: "contact-on-file", email: "owner@example.com", phone: "+14045550199" };

let crm;
let realFetch;

function duplicateResponse(version, contact) {
  if (version === "v4") {
    return {
      error: { code: "VALIDATION_ERROR", message: "This location does not allow duplicated contacts.", details: { contactId: contact.id } }
    };
  }
  return { statusCode: 400, message: "This location does not allow duplicated contacts.", meta: { contactId: contact.id } };
}

function fakeGhl() {
  const contacts = new Map([[ON_FILE.id, { ...ON_FILE, notes: [] }]]);
  let seq = 0;
  async function fetch(url, init = {}) {
    const path = new URL(url).pathname.replace(/\/+$/, "");
    const body = init.body ? JSON.parse(init.body) : {};
    const notes = path.match(/^\/contacts\/([^/]+)\/notes$/);
    if (init.method === "POST" && notes) {
      const contact = contacts.get(decodeURIComponent(notes[1]));
      if (!contact) return Response.json({ message: "Not Found" }, { status: 404 });
      contact.notes.push(body.body);
      return Response.json({ note: { id: "note-" + contact.notes.length } }, { status: 201 });
    }
    if (init.method === "POST" && path === "/contacts") {
      const existing = [...contacts.values()].find((c) =>
        (body.email && c.email.toLowerCase() === body.email.toLowerCase()) || (body.phone && c.phone === body.phone));
      if (existing) return Response.json(duplicateResponse(init.headers.Version, existing), { status: 400 });
      const contact = { id: "contact-new-" + (++seq), email: body.email || "", phone: body.phone || "", notes: [] };
      contacts.set(contact.id, contact);
      return Response.json({ contact: { id: contact.id } }, { status: 201 });
    }
    if (/^\/locations\/[^/]+\/customFields$/.test(path)) return Response.json({ customFields: [] });
    return Response.json({ message: "Not Found" }, { status: 404 });
  }
  return { contacts, fetch };
}

async function postLead(body, ip = "203.0.113.10") {
  const res = {
    statusCode: null,
    body: undefined,
    setHeader() { return this; },
    status(code) { this.statusCode = code; return this; },
    json(payload) { this.body = payload; return this; },
    end() { return this; }
  };
  await handler({ method: "POST", body, headers: { "x-forwarded-for": ip } }, res);
  return res;
}

beforeEach(() => {
  delete process.env.GHL_API_VERSION;
  resetFieldCache();
  crm = fakeGhl();
  realFetch = globalThis.fetch;
  globalThis.fetch = crm.fetch;
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

test("a new lead creates a contact with the lead detail as a note", async () => {
  const res = await postLead({ email: "new.lead@example.com", name: "Pat Lee", notes: "Hood cleaning quote" });
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { success: true });
  const created = crm.contacts.get("contact-new-1");
  assert.equal(created.notes.length, 1);
  assert.match(created.notes[0], /Hood cleaning quote/);
  assert.deepEqual(crm.contacts.get(ON_FILE.id).notes, []);
});

for (const [label, lead, version] of [
  ["email", { email: "Owner@Example.com", notes: "Reschedule this account" }, undefined],
  ["phone", { phone: "(404) 555-0199", message: "Reschedule this account" }, undefined],
  ["email with API version v4", { email: ON_FILE.email, notes: "Reschedule this account" }, "v4"]
]) {
  test(`a lead matching an existing contact's ${label} leaves that contact untouched`, async () => {
    if (version) process.env.GHL_API_VERSION = version;
    const res = await postLead({ ...lead, source: "Front desk" });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body, { success: true });
    assert.deepEqual(crm.contacts.get(ON_FILE.id).notes, []);
    assert.equal(JSON.stringify(res.body).includes(ON_FILE.id), false);
  });
}

test("a filled honeypot is rejected and no contact is created", async () => {
  const res = await postLead({ email: "bot@example.com", name: "Bot", ts_company_url: "https://spam.example" }, "203.0.113.20");
  assert.equal(res.statusCode, 400);
  assert.equal(res.body.success, false);
  assert.equal(crm.contacts.has("contact-new-1"), false);
});

test("attribution including referrer is written when the custom field exists", async () => {
  globalThis.fetch = async (url, init = {}) => {
    const path = new URL(url).pathname;
    if (init.method === "GET" && path.includes("/customFields")) {
      return Response.json({ customFields: [{ id: "fld-referrer", fieldKey: "contact.referrer" }, { id: "fld-landing", fieldKey: "contact.landing_page" }] });
    }
    if (init.method === "POST" && path.replace(/\/+$/, "") === "/contacts") {
      const body = JSON.parse(init.body);
      assert.deepEqual(body.customFields, [
        { id: "fld-referrer", field_value: "https://www.google.com/" },
        { id: "fld-landing", field_value: "/hood-cleaning-atlanta-ga" }
      ]);
    }
    return crm.fetch(url, init);
  };
  const res = await postLead({
    email: "attrib@example.com",
    name: "Attrib Lead",
    referrer: "https://www.google.com/",
    landing_page: "/hood-cleaning-atlanta-ga"
  }, "203.0.113.21");
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.success, true);
});

test("a refused create that is not a duplicate is reported as a failure", async () => {
  globalThis.fetch = async (url, init) => {
    if (init.method === "POST" && new URL(url).pathname === "/contacts/") {
      return Response.json({ message: "Invalid phone", meta: { contactId: ON_FILE.id } }, { status: 400 });
    }
    return crm.fetch(url, init);
  };
  const res = await postLead({ email: ON_FILE.email, notes: "Hello" });
  assert.equal(res.statusCode, 502);
  assert.equal(res.body.success, false);
  assert.deepEqual(crm.contacts.get(ON_FILE.id).notes, []);
});
