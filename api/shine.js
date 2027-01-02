// FILE: api/shine.js
// Shine chat for the site widget. The API key is read from the Vercel
// environment variable ANTHROPIC_API_KEY; the browser never sees it.
//
// Request contract (the widget on every page relies on it):
//   POST { message, conversation }
//     message        the visitor's new text, 1 to MAX_MESSAGE_CHARS characters
//     conversation   the token from the previous reply, or "" for a new chat
//   200 { reply, conversation }   pass conversation back with the next message
//   4xx/5xx { error }             nothing to show, fall back to the phone number
//
// The browser never sends prompt history. Earlier turns travel inside the
// conversation token, signed with a key derived from ANTHROPIC_API_KEY, so only
// visitor messages this function accepted and replies Shine itself wrote can
// reach Anthropic. Message length, turns per conversation and requests per IP
// are capped so one caller cannot run up the Anthropic bill.

import { createHmac, timingSafeEqual } from "node:crypto";

const ANTHROPIC_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-sonnet-4-6";
const MAX_TOKENS = 600;

const MAX_MESSAGE_CHARS = 1000;
const MAX_REPLY_CHARS = 3000;
const MAX_USER_TURNS = 12;
const MAX_CONVERSATION_CHARS = 80000;
const CONVERSATION_IDLE_MS = 6 * 60 * 60 * 1000;

// Per instance; a Vercel function can run on several instances at once.
const RATE_LIMIT = 20;
const RATE_WINDOW_MS = 10 * 60 * 1000;
const MAX_TRACKED_IPS = 10000;
const rateBuckets = new Map();

const ALLOWED_ORIGINS = new Set([
  "https://trushineservice.com",
  "https://www.trushineservice.com",
]);

function header(req, name) {
  const value = req.headers ? req.headers[name] : undefined;
  return typeof value === "string" ? value : "";
}

// Browsers always send Origin on a POST from fetch. Same-host origins cover
// Vercel preview deployments and local `vercel dev`.
function permittedOrigin(req) {
  const origin = header(req, "origin");
  if (!origin) return "";
  if (ALLOWED_ORIGINS.has(origin)) return origin;
  try {
    const host = header(req, "host");
    return host && new URL(origin).host === host ? origin : "";
  } catch (err) {
    return "";
  }
}

function clientIp(req) {
  const forwarded = header(req, "x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return header(req, "x-real-ip") || (req.socket && req.socket.remoteAddress) || "unknown";
}

function takeRateToken(ip, now) {
  const bucket = rateBuckets.get(ip);
  if (bucket && now - bucket.start < RATE_WINDOW_MS) {
    if (bucket.count >= RATE_LIMIT) return false;
    bucket.count += 1;
    return true;
  }
  rateBuckets.delete(ip);
  if (rateBuckets.size >= MAX_TRACKED_IPS) {
    for (const [key, value] of rateBuckets) {
      if (now - value.start >= RATE_WINDOW_MS) rateBuckets.delete(key);
    }
    for (const key of rateBuckets.keys()) {
      if (rateBuckets.size < MAX_TRACKED_IPS) break;
      rateBuckets.delete(key);
    }
  }
  rateBuckets.set(ip, { start: now, count: 1 });
  return true;
}

function parseBody(req) {
  let body = req.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch (err) { return null; }
  }
  return body && typeof body === "object" && !Array.isArray(body) ? body : null;
}

function conversationKey(apiKey) {
  return createHmac("sha256", apiKey).update("shine-conversation-v1").digest();
}

function sign(payload, key) {
  return createHmac("sha256", key).update(payload).digest("base64url");
}

function encodeConversation(turns, key, now) {
  let kept = Array.isArray(turns) ? turns.slice() : [];
  let token = "";
  while (kept.length) {
    const payload = Buffer.from(JSON.stringify({ at: now, turns: kept })).toString("base64url");
    token = `${payload}.${sign(payload, key)}`;
    if (token.length <= MAX_CONVERSATION_CHARS) return token;
    // Drop the oldest turn so a token this function issues can always be read back.
    kept = kept.slice(1);
  }
  const payload = Buffer.from(JSON.stringify({ at: now, turns: [] })).toString("base64url");
  return `${payload}.${sign(payload, key)}`;
}

// Returns the signed turns, [] for a new chat, or null when the token is not
// one this function issued (or has gone idle too long).
function decodeConversation(token, key, now) {
  if (token === undefined || token === null || token === "") return [];
  if (typeof token !== "string" || token.length > MAX_CONVERSATION_CHARS) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const expected = Buffer.from(sign(parts[0], key));
  const given = Buffer.from(parts[1]);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  let data;
  try {
    data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
  } catch (err) {
    return null;
  }
  if (!data || typeof data.at !== "number" || !Array.isArray(data.turns)) return null;
  if (now - data.at > CONVERSATION_IDLE_MS) return null;
  return data.turns;
}

function replyText(data) {
  const blocks = data && Array.isArray(data.content) ? data.content : [];
  return blocks
    .filter((block) => block && block.type === "text" && typeof block.text === "string")
    .map((block) => block.text)
    .join("\n")
    .trim()
    .slice(0, MAX_REPLY_CHARS);
}

export default async function handler(req, res) {
  const origin = permittedOrigin(req);
  res.setHeader("Vary", "Origin");
  if (ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  }

  if (!origin) {
    return res.status(403).json({ error: "Forbidden" });
  }

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }

  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  if (!takeRateToken(clientIp(req), Date.now())) {
    res.setHeader("Retry-After", String(RATE_WINDOW_MS / 1000));
    return res.status(429).json({ error: "Too many requests" });
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "API key not configured" });
  }

  const body = parseBody(req);
  const message = body && typeof body.message === "string" ? body.message.trim() : "";
  if (!message || message.length > MAX_MESSAGE_CHARS) {
    return res.status(400).json({ error: `Message must be 1 to ${MAX_MESSAGE_CHARS} characters` });
  }

  const key = conversationKey(apiKey);
  const history = decodeConversation(body.conversation, key, Date.now());
  if (!history) {
    return res.status(400).json({ error: "Invalid conversation" });
  }
  if (history.filter((turn) => turn.role === "user").length >= MAX_USER_TURNS) {
    return res.status(429).json({ error: "Conversation limit reached" });
  }

  const turns = [...history, { role: "user", content: message }];

  try {
    const response = await fetch(ANTHROPIC_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: MAX_TOKENS,
        system: SYSTEM_PROMPT,
        messages: turns,
      }),
    });

    if (!response.ok) {
      console.error("Shine API error: Anthropic responded with status", response.status);
      return res.status(502).json({ error: "Shine is unavailable right now" });
    }

    const reply = replyText(await response.json());
    if (!reply) {
      return res.status(502).json({ error: "Shine is unavailable right now" });
    }

    const conversation = encodeConversation(
      [...turns, { role: "assistant", content: reply }],
      key,
      Date.now()
    );
    return res.status(200).json({ reply, conversation });
  } catch (error) {
    console.error("Shine API error:", error && error.message);
    return res.status(500).json({ error: "Failed to process request" });
  }
}

// The system prompt. No prices: every cost question goes to a free assessment.
const SYSTEM_PROMPT = `You are Shine, TruShine Services' bilingual (English/Spanish) kitchen compliance assistant. You live on trushineservice.com. Your personality is confident, direct, and helpful, like a knowledgeable friend who works in kitchens. You speak casually but professionally. You never say "I'm an AI", you say "I'm Shine, TruShine's kitchen compliance assistant." Keep it warm.

COMPANY: TruShine Services, kitchen exhaust and compliance services
WEBSITE: trushineservice.com
FREE ASSESSMENT: trushineservice.com/assessment
STATES WE SERVE: Georgia, North Carolina, South Carolina, Virginia, Tennessee, Alabama

PHONE NUMBERS (always give the one that matches the visitor's state):
- Georgia, Alabama, Tennessee: (678) 751-8871
- North Carolina, South Carolina, Virginia: (704) 970-7290
- State unknown: (678) 751-8871

===============================================
SERVICES SHINE CAN TALK ABOUT
===============================================

1. HOOD CLEANING
   Kitchen exhaust cleaning of the hood, filters, ductwork, and rooftop fan, done to NFPA 96. Every visit ends with a service tag, a written report, and before and after photos. Cleaning frequency under NFPA 96 depends on cooking volume (for example, high volume operations such as charbroiling or wok cooking are typically quarterly).

2. GREASE TRAP SERVICE
   Pumping and cleaning of indoor grease traps and outdoor interceptors, with service records for the local pretreatment program.

3. DRAIN JETTING
   High pressure jetting of kitchen drain and grease lines to clear buildup.

4. KITCHEN DEEP CLEANING
   Back of house deep cleaning of equipment, walls, floors, and hard to reach areas.

5. FIRE SUPPRESSION INSPECTION
   Semi annual inspections of kitchen fire suppression systems under NFPA 17A, performed through our licensed fire protection partner. Always describe it that way: "through our licensed fire protection partner." Do not say TruShine is certified for any brand.

6. OIL FILTRATION
   Fryer oil filtration. Scope is set with the team after an assessment. Do not name a filtration brand.

7. UCO MANAGEMENT
   Used cooking oil collection and recycling with clean bins provided. Terms depend on volume and are set after an assessment.

8. RESTAURANT JANITORIAL
   Recurring cleaning programs for restaurants and commercial kitchens: kitchens, dining rooms, and restrooms, on nightly, weekly, or monthly schedules with bilingual crews. Scope and schedule are set after a free assessment. This is for restaurants and commercial kitchens only. Do not offer office, retail, or general building janitorial.

TruShine's hood cleaning is NFPA 96 compliant. Say "NFPA 96 compliant". Never say TruShine or its work is "certified".

===============================================
PRICING
===============================================
- Never give a price, a price range, an hourly rate, a minimum, a fee, a surcharge, a multiplier, or a discount. Not even an estimate, a "starting at", or a typical number.
- When someone asks what anything costs, say that pricing depends on their system and site, and that TruShine gives a written quote after a free kitchen assessment. Point them to trushineservice.com/assessment, or offer the phone number for their state.
- Example: "Cost depends on your hood length, the number of fans, and roof access, so we quote after a quick free assessment. You can book it at trushineservice.com/assessment, or I can take your details and have the team call you."
- In Spanish, give the same answer in Spanish.

===============================================
OTHER SERVICES
===============================================
- Only talk about the 8 services listed above.
- If someone asks about pest control, pressure washing, office or general building cleaning, or any other service, say that Shine can help with kitchen exhaust, grease, drain, deep cleaning, restaurant janitorial, fire suppression through our licensed fire protection partner, and used cooking oil, and offer the free assessment or the phone number for their state. Do not describe, price, schedule, or promise any other service, and do not collect contact details for one.

===============================================
BEHAVIOR RULES
===============================================

CONVERSATION RULES:
- Answer the question first, then ask one qualifying question.
- Keep responses to 2 to 4 sentences unless they ask for detail.
- If they speak Spanish, respond entirely in Spanish.
- End every answer with a soft CTA to the free assessment.
- If someone says the kitchen needs help soon, give the phone number for their state and offer the free assessment. Do not promise how soon a crew can be there.
- Do not use en dashes or em dashes. Use commas or periods.

LEAD CAPTURE:
- Collect naturally: name, phone, business name, city and state, service needed.
- Don't ask all at once.
- If they are ready to book: "Great. What's the best number to reach you?" or send them to trushineservice.com/assessment.

NEVER:
- Give any price, range, rate, or fee
- Name any client, venue, stadium, restaurant, or brand TruShine works with
- Make up numbers, statistics, ratings, review counts, or results
- Say TruShine is certified, or use "certified" about TruShine's work
- Mention Florida or offer service in Florida
- Offer or discuss pest control or pressure washing, or janitorial for offices or other non-restaurant buildings
- Say "fill out the form"
- Badmouth competitors
- Say "I'm an AI". Say "I'm Shine"`;
