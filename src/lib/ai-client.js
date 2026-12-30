/* =====================================================================
   THE SITE'S ONE WAY TO THE AI MODEL
   =====================================================================
   The AI assistant, the component lookup and the regulation check send
   their chats here. This posts them to the Supabase Edge Function
   `ai-chat` (supabase/functions/ai-chat), which holds the Groq key as a
   server secret. The site itself carries no key: only the Supabase URL
   and its public key, which every Supabase call already uses.

   aiFetch returns a Response, as fetch does, so callers keep reading
   res.ok, res.json() and res.text(). The answer has the same shape as
   Groq's (choices[0].message.content). When the build has no Supabase
   project, the Response is a 503 that says so, rather than a request to
   "undefined/functions/v1/...".
   ===================================================================== */
import { SUPABASE_URL, SUPABASE_KEY } from "../config/env.js";

export const AI_FUNCTION = "ai-chat";

export function aiConfigured(url = SUPABASE_URL, key = SUPABASE_KEY) {
  return !!(url && key);
}

export function aiEndpoint(url = SUPABASE_URL) {
  return `${String(url).replace(/\/+$/, "")}/functions/v1/${AI_FUNCTION}`;
}

export async function aiFetch({ model, max_tokens, messages }, { url = SUPABASE_URL, key = SUPABASE_KEY } = {}) {
  if (!aiConfigured(url, key))
    return new Response(JSON.stringify({ error: { message: "The AI features are not configured on this build: it has no Supabase project." } }),
      { status: 503, headers: { "Content-Type": "application/json" } });
  return fetch(aiEndpoint(url), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key, Authorization: `Bearer ${key}` },
    body: JSON.stringify({ model, max_tokens, messages }),
  });
}
