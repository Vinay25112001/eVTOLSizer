/* =====================================================================
   WHICH MODEL THE AI FEATURES CALL — one decision, in one place
   =====================================================================
   THE MODEL ID WAS WRITTEN OUT IN THREE PLACES and two of them named a
   model Groq had already switched off, so the assistant answered every
   question with

       AI 404: The model `llama-3.1-8b-instant` does not exist or you do
       not have access to it.

   The error is two claims joined by "or", and the first one is the true
   one: Groq DECOMMISSIONED it. From their own deprecations page —

       llama-3.1-8b-instant    shut down 16 Aug 2026 -> openai/gpt-oss-20b
       llama-3.3-70b-versatile shut down 16 Aug 2026 -> openai/gpt-oss-120b

   so the IDs below are Groq's OWN documented replacements rather than a
   guess at a similar-sounding model. Both are on the FREE plan: 30
   requests/min, 1,000/day, 8,000 tokens/min, 200,000 tokens/day.

   NOTHING HERE IS PERMANENT, AND THE FILE IS BUILT ON THAT ASSUMPTION.
   Groq retires models on a schedule and has done so repeatedly —
   `qwen/qwen3.6-27b` was replaced about a month after it appeared. Their
   policy distinguishes PRODUCTION models, which get "a clear migration
   path and recommended replacement model", from PREVIEW models, which
   "may be discontinued at short notice"; these two are production. What
   this module buys is that the next retirement is a one-line edit here
   instead of three edits plus whatever prose quotes the name, and that
   `describeModelError` turns the failure into something a user can act
   on rather than a raw 404.
   ===================================================================== */

/* FAST is the conversational path — short summaries, chat turns, the
   regulatory check. LARGE is for the one call that asks for structured
   JSON across a whole component category, where the small model's
   formatting is not reliable enough. */
export const GROQ_MODEL_FAST = "openai/gpt-oss-20b";
export const GROQ_MODEL_LARGE = "openai/gpt-oss-120b";

/* What to show a human next to the answer. Kept here so a label can
   never name a different model from the one that produced the text —
   the failure this module exists to prevent, in its cosmetic form. */
export const GROQ_MODEL_LABEL = {
  [GROQ_MODEL_FAST]: "GPT-OSS 20B via Groq",
  [GROQ_MODEL_LARGE]: "GPT-OSS 120B via Groq",
};

/* ── A MODEL CANNOT BE ASKED WHEN ITS OWN KNOWLEDGE ENDS ───────────────
   The regulatory panel used to instruct the model to print its training
   cutoff on the first line, so a reader could judge what the answer was
   worth. THE MODEL CONFABULATES THE CUTOFF TOO. Asked twice, gpt-oss-20b
   answered "2021" once and "September 2026" once -- the second being the
   month it was asked, which would mean it knew about its own conversation.

   OpenAI's model card for gpt-oss-120b and gpt-oss-20b (5 August 2025)
   states the cutoff, so it is written here as a fact about the model
   rather than requested from it. The whole point of printing a cutoff is
   to bound what the answer can be trusted for; a bound the model invents
   bounds nothing.

   These dates move only when the model id above moves. */
export const GROQ_MODEL_CUTOFF = {
  [GROQ_MODEL_FAST]: "30 June 2024",
  [GROQ_MODEL_LARGE]: "30 June 2024",
};

/* Turn a failed call into a sentence that says what to do about it.

   A decommissioned model and an unfunded key produce the SAME HTTP 404
   from Groq, with "does not exist or you do not have access to it", so
   the message alone cannot tell a user which of the two happened. The
   ai-chat function (supabase/functions/ai-chat) asks Groq which models its
   key CAN reach and returns that list with the 404 as error.available,
   which separates the two cases: a list that comes back means the key is
   fine and the model is gone.

   bodyText is the function's reply: {"error":{"message", "available"}}.
   Any other text is reported as it is. */
export async function describeModelError(status, bodyText) {
  let said = bodyText || "";
  let available = null;
  try {
    const j = JSON.parse(bodyText);
    if (j && j.error) {
      if (typeof j.error.message === "string") said = j.error.message;
      if (Array.isArray(j.error.available)) available = j.error.available;
    }
  } catch { /* not the function's JSON: report the text */ }

  const modelGone = status === 404 || /does not exist|do not have access/i.test(said);
  if (!modelGone)
    return `The AI service returned ${status}. ${said.slice(0, 200)}`;
  if (available && available.length)
    return `This build asks for a model the server's API key cannot reach — most likely one Groq has `
         + `retired. The key currently has: ${available.join(", ")}. Set the ID in `
         + `src/lib/ai-model.js and in supabase/functions/ai-chat/policy.js to one of those.`;
  return `The model this build asks for is unavailable, and the server could not list what its `
       + `key can reach — so either the key is invalid or the service is unreachable. `
       + `Groq's deprecations page lists current replacements.`;
}
