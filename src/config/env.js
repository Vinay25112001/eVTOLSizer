/* =====================================================================
   SETTINGS: THE ONE MODULE THAT READS THE BUILD ENVIRONMENT
   =====================================================================
   Every value the build injects (import.meta.env) is read here and nowhere
   else, so one file answers "what does this site need to run?", and one
   gate (validation/env-config.mjs) can hold that list against .env.example
   and the deploy workflow.

   NOTHING HERE IS SECRET. Vite writes every VITE_* value into the client
   bundle, where any visitor can read it. A value that must stay secret
   cannot be a VITE_* variable at all: it has to live in a server function.

   STAGES. The build's mode names the stage:
     development  `npm run dev` (the local dev server)
     staging      `npm run build:staging` (the Cloudflare Pages copy)
     production   `npm run build` (evtolsizer.live)
     test         the Node gates, which define MODE "test"
   Any other mode is treated as development, so a mistyped mode shows the
   development badge instead of passing itself off as production.

   PLAIN NODE. A script that imports this module outside Vite and esbuild
   has no import.meta.env. Every read below is guarded, so such an import
   gets undefined values instead of a TypeError at load. Each read stays the
   literal form `import.meta.env.VITE_<NAME>`, because that is the text Vite
   replaces and the text validation/deploy-env.mjs scans. A read followed by
   `||` or `??` is one the code is designed to run without.
   ===================================================================== */
const HAS = typeof import.meta.env === "object" && import.meta.env !== null;

export const STAGES = ["development", "staging", "production", "test"];

export function stageOf(mode) {
  return STAGES.includes(mode) ? mode : "development";
}

export const MODE = HAS ? import.meta.env.MODE : undefined;
export const STAGE = stageOf(MODE);
export const BASE_URL = HAS ? import.meta.env.BASE_URL : undefined;

/* Supabase: accounts, saved and shared designs, the gallery, branding.
   The key is the public (anon or publishable) key. It reaches only what
   row-level security lets it reach. */
export const SUPABASE_URL = HAS ? import.meta.env.VITE_SUPABASE_URL : undefined;
export const SUPABASE_KEY = HAS ? import.meta.env.VITE_SUPABASE_KEY : undefined;

/* "custom" (the default) or "supabase". See src/lib/supabaseAuth.js. */
export const AUTH_MODE = (HAS ? import.meta.env.VITE_AUTH_MODE || "custom" : "custom");

/* EmailJS: one-time-password mail. Empty means unconfigured, and
   sendOTPEmail fails loudly rather than borrowing another account. */
export const EMAILJS_SERVICE  = (HAS ? import.meta.env.VITE_EMAILJS_SERVICE  || "" : "");
export const EMAILJS_TEMPLATE = (HAS ? import.meta.env.VITE_EMAILJS_TEMPLATE || "" : "");
export const EMAILJS_KEY      = (HAS ? import.meta.env.VITE_EMAILJS_KEY      || "" : "");

/* Single sign-on code. Empty disables SSO sign-up, the secure default. */
export const SSO_CODE = (HAS ? import.meta.env.VITE_SSO_CODE ?? "" : "");

/* Groq: the AI assistant, component lookup and regulation tracker.
   THIS KEY IS PUBLIC IN THE BUNDLE, which is why it is being moved
   behind a server function. Until then it is read here like the rest. */
export const GROQ_KEY = HAS ? import.meta.env.VITE_GROQ_KEY : undefined;

/* The badge text for a stage, or null where no badge is shown. Production
   shows nothing, and neither do the gates, whose renders must not change. */
export function stageBadgeText(stage, build) {
  if (stage === "production" || stage === "test") return null;
  const name = stage === "staging" ? "STAGING" : "DEVELOPMENT";
  const commit = build && build.commit && build.commit !== "unknown" ? build.commit.slice(0, 7) : null;
  return commit ? `${name} · ${commit}${build.dirty ? " (uncommitted)" : ""}` : name;
}
