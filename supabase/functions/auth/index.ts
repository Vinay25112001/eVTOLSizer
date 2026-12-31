// Supabase Edge Function "auth": every sign-in check runs here, with the
// project's secret key, never in the browser. The rules are in handler.js
// (tested by validation/auth-function.mjs); this file only connects them to
// the database, Supabase Auth and the mail service.
//
// Secrets the function reads (supabase secrets set NAME=value):
//   SUPABASE_URL, SUPABASE_SECRET_KEYS, SUPABASE_PUBLISHABLE_KEYS
//                          set by Supabase itself (the legacy SUPABASE_SERVICE_ROLE_KEY
//                          and SUPABASE_ANON_KEY are used when the new ones are absent)
//   EMAILJS_SERVICE_ID     required   the EmailJS service the codes go out through
//   EMAILJS_TEMPLATE_ID    required   its template, with {{to_email}} and {{otp_code}}
//   EMAILJS_PUBLIC_KEY     required   the EmailJS account's public key
//   EMAILJS_PRIVATE_KEY    required   its private key (EmailJS Account > Security must allow
//                                     API calls from servers, with the private key required)
//   AUTH_CODE_PEPPER       optional   key for the code and ticket hashes (default: the secret key)
//   AUTH_PER_MINUTE        optional   requests a minute from one address (default 20)
//   AUTH_TEST_MODE         STAGING ONLY. "example.test-only" returns the code in the answer for
//                          addresses @example.test (nobody can receive mail there), so the
//                          staging checks can sign in without a mailbox. Never set it on live.
// Deploy with --no-verify-jwt: the sign-in calls carry the public key, not a user token;
// change-password checks the user's token itself. Set-up steps: docs/AUTH.md.
import { createClient } from "npm:@supabase/supabase-js@2";
import { makeHandler, makeLimiter } from "./handler.js";
import { verifyPbkdf2 } from "./pbkdf2.js";

const env = (k: string) => Deno.env.get(k) ?? "";
const firstKey = (json: string, fallback: string) => {
  try {
    const o = JSON.parse(json || "{}");
    return String(o.default ?? Object.values(o)[0] ?? fallback);
  } catch { return fallback; }
};

const URL_ = env("SUPABASE_URL");
const SECRET = firstKey(env("SUPABASE_SECRET_KEYS"), env("SUPABASE_SERVICE_ROLE_KEY"));
const PUBLISHABLE = firstKey(env("SUPABASE_PUBLISHABLE_KEYS"), env("SUPABASE_ANON_KEY"));
const MAIL = {
  service: env("EMAILJS_SERVICE_ID"), template: env("EMAILJS_TEMPLATE_ID"),
  pub: env("EMAILJS_PUBLIC_KEY"), priv: env("EMAILJS_PRIVATE_KEY"),
};
const PEPPER = env("AUTH_CODE_PEPPER") || SECRET;
const TEST_MODE = env("AUTH_TEST_MODE") === "example.test-only";
const perMinute = Number(env("AUTH_PER_MINUTE") || "20");

const opts = { auth: { persistSession: false, autoRefreshToken: false } };
const admin = createClient(URL_ || "http://invalid", SECRET || "none", opts);
const visitor = () => createClient(URL_ || "http://invalid", PUBLISHABLE || "none", opts);

type Res<T> = { data: T; error: { message: string; code?: string; status?: number } | null };
const must = <T>({ data, error }: Res<T>): T => { if (error) throw new Error(error.message); return data; };

const USER_COLUMNS = "id,email,first_name,last_name,username,mobile,org,pw_hash,provider,avatar,created_at,auth_id";
const oneUser = async (col: string, v: unknown) =>
  (must(await admin.from("evtol_users").select(USER_COLUMNS).eq(col, v).limit(1)) ?? [])[0] ?? null;

const pepperKey = PEPPER
  ? crypto.subtle.importKey("raw", new TextEncoder().encode(PEPPER), { name: "HMAC", hash: "SHA-256" }, false, ["sign"])
  : null;
const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");

const handle = makeHandler({
  ready: !!(URL_ && SECRET && PUBLISHABLE && MAIL.service && MAIL.template && MAIL.pub && MAIL.priv),
  limiter: makeLimiter({ perMinute: Number.isFinite(perMinute) && perMinute > 0 ? perMinute : 20 }),
  failLimiter: makeLimiter({ perMinute: 10 }),
  hash: async (text: string) => hex(await crypto.subtle.sign("HMAC", await pepperKey!, new TextEncoder().encode(text))),
  legacyVerify: verifyPbkdf2,
  exposeCodeFor: (email: string) => TEST_MODE && email.endsWith("@example.test"),

  store: {
    create: async (row: Record<string, unknown>) => {
      must(await admin.from("auth_flows").insert(row));
      /* Steps older than a day can never be finished (30-minute limit) and
         are past the hourly count, so each new step clears them away. */
      const old = new Date(Date.now() - 24 * 3_600_000).toISOString();
      await admin.from("auth_flows").delete().lt("created_at", old);
    },
    byTicketHash: async (h: string) => must(await admin.from("auth_flows").select("*").eq("ticket_hash", h).maybeSingle()),
    countSince: async (email: string, since: string) => {
      const { count, error } = await admin.from("auth_flows").select("id", { count: "exact", head: true })
        .eq("email", email).gte("created_at", since);
      if (error) throw new Error(error.message);
      return count ?? 0;
    },
    bumpAttempts: async (id: string) => Number(must(await admin.rpc("auth_flow_attempt", { p_id: id }))),
    update: async (id: string, patch: Record<string, unknown>) => { must(await admin.from("auth_flows").update(patch).eq("id", id)); },
    consume: async (id: string) => {
      const d = must(await admin.from("auth_flows").update({ used_at: new Date().toISOString() })
        .eq("id", id).is("used_at", null).select("id"));
      return (d ?? []).length === 1;
    },
  },

  users: {
    byEmail: (e: string) => oneUser("email", e),
    byMobile: (m: string) => oneUser("mobile", m),
    byUsername: (u: string) => oneUser("username", u),
    byId: (id: string) => oneUser("id", id),
    byAuthId: (a: string) => oneUser("auth_id", a),
    insert: async (row: Record<string, unknown>) => { must(await admin.from("evtol_users").insert(row)); },
    update: async (id: string, patch: Record<string, unknown>) => { must(await admin.from("evtol_users").update(patch).eq("id", id)); },
    notify: async (userId: string, n: { title: string; body: string; type?: string }) => {
      must(await admin.from("evtol_notifs").insert({
        id: `${userId}_${Date.now()}`, user_id: userId, title: n.title, body: n.body,
        type: n.type ?? "info", read: false, time: new Date().toISOString(),
      }));
    },
  },

  auth: {
    createUser: async ({ email, password }: { email: string; password?: string }) => {
      const { data, error } = await admin.auth.admin.createUser({ email, password: password || undefined, email_confirm: true });
      if (error) {
        if (error.code === "email_exists" || /already (been )?registered/i.test(error.message)) throw { exists: true };
        throw new Error(error.message);
      }
      return data.user!.id;
    },
    // generateLink returns the existing user; the link itself is never sent.
    idByEmail: async (email: string) => must(await admin.auth.admin.generateLink({ type: "magiclink", email })).user.id,
    setPassword: async (id: string, password: string) => { must(await admin.auth.admin.updateUserById(id, { password })); },
    passwordOk: async (email: string, password: string) => {
      const { data, error } = await visitor().auth.signInWithPassword({ email, password });
      if (error) {
        if (error.code === "invalid_credentials" || error.status === 400) return false;
        throw new Error(error.message);
      }
      // The check made a session nobody will use: end it at once.
      try { await admin.auth.admin.signOut(data.session!.access_token, "local"); } catch { /* it expires anyway */ }
      return true;
    },
    session: async (email: string) => {
      const link = must(await admin.auth.admin.generateLink({ type: "magiclink", email }));
      const v = must(await visitor().auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" }));
      const s = v.session!;
      return { access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at, expires_in: s.expires_in, token_type: s.token_type };
    },
    userFromToken: async (jwt: string) => {
      const { data, error } = await admin.auth.getUser(jwt);
      return error ? null : data.user;
    },
  },

  mail: {
    sendCode: async (email: string, code: string) => {
      const r = await fetch("https://api.emailjs.com/api/v1.0/email/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          service_id: MAIL.service, template_id: MAIL.template, user_id: MAIL.pub, accessToken: MAIL.priv,
          template_params: { to_email: email, otp_code: code },
        }),
      });
      if (!r.ok) throw new Error(`EmailJS ${r.status}`);
    },
  },

  random: {
    // Uniform over 000000-999999: 4,294,000,000 is a multiple of 10^6.
    code: () => {
      const a = new Uint32Array(1);
      do crypto.getRandomValues(a); while (a[0] >= 4_294_000_000);
      return String(a[0] % 1_000_000).padStart(6, "0");
    },
    ticket: () => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32))))
      .replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
    uid: () => {
      const abc = "0123456789abcdefghijklmnopqrstuvwxyz";
      const out: string[] = [];
      const a = new Uint8Array(1);
      while (out.length < 8) { crypto.getRandomValues(a); if (a[0] < 252) out.push(abc[a[0] % 36]); }
      return out.join("");
    },
  },
});

export default { fetch: handle };
