/* =====================================================================
   THE SITE'S SIDE OF SIGNING IN
   =====================================================================
   Every check is made by the Supabase Edge Function "auth"
   (supabase/functions/auth). This module only:
     - asks it (authCall),
     - keeps the signed-in session in localStorage ("evtol_session"):
       the account's own profile fields plus the Supabase Auth tokens,
     - hands every database call a header with the user's access token
       (restHeaders), renewing the token shortly before it runs out.

   Without the token every database call runs as the anonymous role,
   which since CHG-134 can read only the public gallery, the leaderboard
   and shared designs. A session saved before CHG-134 has no token, so it
   is treated as signed out and the person signs in again once.
   ===================================================================== */
import { SUPABASE_URL, SUPABASE_KEY } from "../config/env.js";

const SESSION_KEY = "evtol_session";
export const SESSION_EVENT = "evtol-session-changed";
const RENEW_BEFORE_S = 60;

function announce() {
  try { window.dispatchEvent(new Event(SESSION_EVENT)); } catch { /* no window in tests */ }
}

/* The saved session, or null. One without tokens (from before CHG-134)
   is removed, so the header and the database agree that nobody is in. */
export function getSession() {
  let s = null;
  try { s = JSON.parse(localStorage.getItem(SESSION_KEY) || "null"); } catch { s = null; }
  if (s && !(s.auth && s.auth.access_token && s.auth.refresh_token)) {
    try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
    return null;
  }
  return s;
}

export function saveSession(s) {
  localStorage.setItem(SESSION_KEY, JSON.stringify(s));
}

/* Signs out here, and ends the token on the server when there is one. */
export function clearSession() {
  const s = getSession();
  try { localStorage.removeItem(SESSION_KEY); } catch { /* ignore */ }
  if (s?.auth?.access_token && SUPABASE_URL && SUPABASE_KEY) {
    fetch(`${SUPABASE_URL}/auth/v1/logout?scope=local`, {
      method: "POST",
      headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${s.auth.access_token}` },
    }).catch(() => { /* the token expires on its own */ });
  }
}

/* The session object the studios use, from the function's answer. */
export function buildSession(profile, session) {
  const first = profile.first_name || "";
  const last = profile.last_name || "";
  const name = `${first} ${last}`.trim() || (profile.email || "").split("@")[0] || "User";
  return {
    id: profile.id, name, firstName: first, lastName: last,
    email: profile.email, mobile: profile.mobile || null, org: profile.org || null,
    avatar: (profile.avatar || name[0] || "U").toUpperCase(),
    hasPassword: !!profile.has_password,
    auth: {
      access_token: session.access_token,
      refresh_token: session.refresh_token,
      expires_at: session.expires_at || Math.floor(Date.now() / 1000) + (session.expires_in || 3600),
    },
  };
}

/* Asks the auth function. Never throws: {ok, status, data} or {ok:false, status, error:{code, message}}. */
export async function authCall(action, body = {}, { token } = {}) {
  if (!SUPABASE_URL || !SUPABASE_KEY)
    return { ok: false, status: 503, error: { code: "not_configured", message: "This build has no database configured." } };
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/functions/v1/auth`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY, Authorization: `Bearer ${token || SUPABASE_KEY}` },
      body: JSON.stringify({ ...body, action }),
    });
  } catch {
    return { ok: false, status: 0, error: { code: "offline", message: "Could not reach the sign-in server. Check your connection." } };
  }
  let j = null;
  try { j = await r.json(); } catch { j = null; }
  if (!r.ok) return { ok: false, status: r.status, error: j?.error ?? { code: "server", message: `Sign-in failed (${r.status}).` } };
  return { ok: true, status: r.status, data: j };
}

let renewing = null;

async function renew(s) {
  let r;
  try {
    r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: SUPABASE_KEY },
      body: JSON.stringify({ refresh_token: s.auth.refresh_token }),
    });
  } catch {
    return s.auth.access_token;            // offline: the old token is all there is
  }
  if (!r.ok) {
    /* Another tab may have renewed it first: use what that tab saved. */
    const now = getSession();
    if (now && now.auth.refresh_token !== s.auth.refresh_token) return now.auth.access_token;
    if (r.status >= 400 && r.status < 500) { clearSession(); announce(); }
    return null;
  }
  const j = await r.json();
  const cur = getSession();
  if (!cur) return null;
  cur.auth = {
    access_token: j.access_token,
    refresh_token: j.refresh_token,
    expires_at: j.expires_at || Math.floor(Date.now() / 1000) + (j.expires_in || 3600),
  };
  saveSession(cur);
  return cur.auth.access_token;
}

/* The user's access token, renewed when it has less than a minute left; null when signed out. */
export async function accessToken() {
  const s = getSession();
  if (!s) return null;
  if ((s.auth.expires_at || 0) - Date.now() / 1000 > RENEW_BEFORE_S) return s.auth.access_token;
  renewing ??= renew(s).finally(() => { renewing = null; });
  return renewing;
}

/* Headers for a database call: the user's token when signed in, else the public key. */
export async function restHeaders(extra = {}) {
  const t = await accessToken();
  return { apikey: SUPABASE_KEY, Authorization: `Bearer ${t || SUPABASE_KEY}`, "Content-Type": "application/json", ...extra };
}
