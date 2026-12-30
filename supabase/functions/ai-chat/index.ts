// Supabase Edge Function "ai-chat": the site's AI features reach Groq only
// through here, so the Groq key is a server secret and never in the site.
// The rules are in policy.js and handler.js (tested by validation/ai-proxy.mjs);
// this file only connects them to Groq and to the function's secrets:
//   GROQ_API_KEY    required   the Groq key (supabase secrets set GROQ_API_KEY=...)
//   AI_PER_MINUTE   optional   requests a minute from one address (default 20)
//   AI_IP_SALT      optional   salt for the address hash (default: the Groq key)
// Deploy and set-up steps: docs/AI-PROXY.md.
import { makeHandler, makeLimiter, hashIp } from "./handler.js";

const GROQ = "https://api.groq.com/openai/v1";
const key = Deno.env.get("GROQ_API_KEY") ?? "";
const salt = Deno.env.get("AI_IP_SALT") ?? key;
const perMinute = Number(Deno.env.get("AI_PER_MINUTE") ?? "20");

const handle = makeHandler({
  groqKey: key,
  limiter: makeLimiter({ perMinute: Number.isFinite(perMinute) && perMinute > 0 ? perMinute : 20 }),
  hash: (ip: string) => hashIp(ip, salt),
  callGroq: async (body: unknown) => {
    const r = await fetch(`${GROQ}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
    });
    const text = await r.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON: text is kept */ }
    return { status: r.status, text, json };
  },
  listModels: async () => {
    const r = await fetch(`${GROQ}/models`, { headers: { Authorization: `Bearer ${key}` } });
    if (!r.ok) return null;
    const j = await r.json();
    return (j.data ?? []).map((m: { id?: string }) => m.id).filter(Boolean).sort();
  },
});

export default { fetch: handle };
