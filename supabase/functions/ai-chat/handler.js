/* =====================================================================
   THE ai-chat FUNCTION'S REQUEST HANDLER
   =====================================================================
   Plain JavaScript with its outside world passed in (the Groq calls, the
   per-caller limiter, the IP hash), so validation/ai-proxy.mjs can run it
   under Node with stand-ins and index.ts only wires the real ones.

   What bounds the cost is Groq's own limit on the account: the free plan's
   daily quota per model, or, on a paid plan, the organisation's monthly
   spend limit (Settings > Billing > Limits), which the owner sets. This
   handler bounds each request (policy.js) and slows a single caller: at
   most `perMinute` requests a minute from one address, per running copy
   of the function. That limit is best effort. The address comes from the
   X-Forwarded-For header, which a caller can set, and each copy of the
   function counts on its own. The address is kept only as a salted hash,
   for one minute.

   Responses carry their own CORS headers, so the browser can read every
   answer, errors included.
   ===================================================================== */
import { shapeRequest, LIMITS } from "./policy.js";

export const CORS_HEADERS = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
});

/* The first address in X-Forwarded-For, if it looks like one. */
export function clientIp(headers) {
  const xf = headers.get("x-forwarded-for");
  if (!xf) return null;
  const first = xf.split(",")[0].trim();
  return /^[0-9A-Fa-f:.]{3,45}$/.test(first) ? first : null;
}

export async function hashIp(ip, salt) {
  const bytes = new TextEncoder().encode(`${salt}|${ip}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(digest.slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
}

/* At most perMinute calls a minute per key; keys older than the current
   minute are dropped, so nothing is kept longer than that. */
export function makeLimiter({ perMinute, now = () => Date.now() }) {
  let minute = -1;
  const counts = new Map();
  return (key) => {
    const m = Math.floor(now() / 60000);
    if (m !== minute) { minute = m; counts.clear(); }
    const n = (counts.get(key) ?? 0) + 1;
    counts.set(key, n);
    return n <= perMinute;
  };
}

export function makeHandler({ groqKey, callGroq, listModels, limiter, hash }) {
  const json = (status, obj) =>
    new Response(JSON.stringify(obj), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });
  const fail = (status, message, extra = {}) => json(status, { error: { message, ...extra } });

  return async function handle(req) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
    if (req.method !== "POST") return fail(405, "Use POST.");
    if (!groqKey) return fail(503, "The AI service is not configured on the server: the GROQ_API_KEY secret is not set.");

    const text = await req.text();
    if (text.length > LIMITS.maxBodyChars) return fail(413, "The request is too large.");
    let body;
    try { body = JSON.parse(text); } catch { return fail(400, "The request is not JSON."); }
    const shaped = shapeRequest(body);
    if (!shaped.ok) return fail(shaped.status, shaped.error);

    const ip = clientIp(req.headers);
    if (ip && limiter && !limiter(await hash(ip)))
      return fail(429, "Too many AI requests from this address. Wait a minute and try again.");

    let r;
    try { r = await callGroq(shaped.groq); } catch { return fail(502, "The AI service could not be reached."); }
    if (r.status === 200) {
      const content = r.json?.choices?.[0]?.message?.content ?? "";
      return json(200, { model: shaped.groq.model, choices: [{ message: { role: "assistant", content } }] });
    }
    const said = (r.json?.error?.message ?? r.text ?? "").slice(0, 300);
    if (r.status === 404 || /does not exist|do not have access/i.test(said)) {
      let available = null;
      try { available = await listModels(); } catch { /* reported as null */ }
      return fail(404, said, { available });
    }
    return fail(r.status >= 400 && r.status <= 599 ? r.status : 502, said || `The AI service returned ${r.status}.`);
  };
}
