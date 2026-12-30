/* =====================================================================
   WHAT THE SITE MAY ASK THE MODEL, AND NOTHING ELSE
   =====================================================================
   The AI features used to call Groq straight from the browser with a key
   built into the site, so any visitor could copy the key and use it for
   anything Groq offers. They now call the Supabase Edge Function
   `ai-chat`, which holds the key as a server secret and forwards only what
   this module lets through:

     - one of the two models the site uses (src/lib/ai-model.js);
     - a chat of 1 to 12 messages, each a role (system, user, assistant)
       and plain text, at most 30,000 characters each and 60,000 in all;
     - at most 2,000 completion tokens (the site asks for 250 to 2,000);
     - nothing else: tools, streaming, sampling settings and any other
       field are dropped, not forwarded.

   Plain JavaScript with no imports, so the Deno function and the Node
   gate (validation/ai-proxy.mjs) run the same file.
   ===================================================================== */
export const AI_MODELS = Object.freeze(["openai/gpt-oss-20b", "openai/gpt-oss-120b"]);
export const ROLES = Object.freeze(["system", "user", "assistant"]);
export const LIMITS = Object.freeze({
  maxCompletionTokens: 2000,
  defaultCompletionTokens: 800,
  maxMessages: 12,
  maxCharsPerMessage: 30000,
  maxCharsTotal: 60000,
  maxBodyChars: 200000,
});

const refuse = (status, error) => ({ ok: false, status, error });

/* The request Groq receives, or why there is none. */
export function shapeRequest(body) {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return refuse(400, "The request must be a JSON object.");
  if (!AI_MODELS.includes(body.model))
    return refuse(400, `This model is not offered: ${String(body.model).slice(0, 80)}.`);
  const asked = body.max_completion_tokens ?? body.max_tokens ?? LIMITS.defaultCompletionTokens;
  if (!Number.isInteger(asked) || asked < 1)
    return refuse(400, "max_tokens must be a positive whole number.");
  const list = body.messages;
  if (!Array.isArray(list) || list.length < 1 || list.length > LIMITS.maxMessages)
    return refuse(400, `A chat must have between 1 and ${LIMITS.maxMessages} messages.`);
  const messages = [];
  let total = 0;
  for (const m of list) {
    if (!m || typeof m !== "object" || !ROLES.includes(m.role) || typeof m.content !== "string")
      return refuse(400, "Each message needs a role (system, user or assistant) and text content.");
    if (m.content.length > LIMITS.maxCharsPerMessage)
      return refuse(413, `A message is longer than ${LIMITS.maxCharsPerMessage} characters.`);
    total += m.content.length;
    messages.push({ role: m.role, content: m.content });
  }
  if (total > LIMITS.maxCharsTotal)
    return refuse(413, `The chat is longer than ${LIMITS.maxCharsTotal} characters in all.`);
  return {
    ok: true,
    groq: { model: body.model, messages, max_completion_tokens: Math.min(asked, LIMITS.maxCompletionTokens) },
  };
}
