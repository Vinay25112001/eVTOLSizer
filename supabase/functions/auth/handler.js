/* =====================================================================
   THE auth FUNCTION'S REQUEST HANDLER
   =====================================================================
   Until CHG-134 every sign-in check ran in the browser. The site read
   account rows (password hashes included) with the public key, compared
   hashes in the page, made the 6-digit email code in the page and checked
   it there, so any of it could be skipped or read by anyone. The database
   was open to that key too, so nothing on the server stood behind it.

   Now the browser only asks. This handler, run as the Supabase Edge
   Function "auth" with the project's secret key, does every check:

     login     {identifier, password}   password checked here, then a code
     register  {firstName, lastName, email, mobile, org}       a code
     email     {email}                  a code (the "Continue with email" way in)
     reset     {email}                  a code, then set-password
     resend    {ticket}                 a fresh code for the same flow
     finish    {ticket, code[, password]}  the code; returns the session
     set-password {ticket, password}    after a verified reset code
     change-password {oldPassword, password}  with the user's access token

   Each start makes a FLOW: a random ticket (only its hash is stored), the
   purpose, the email, and the hash of the current code. The code is bound
   to its ticket, lives 5 minutes, may be resent after 60 s at most 5
   times, and the flow dies after 5 wrong codes or 30 minutes. One email
   may start at most 10 flows an hour. A finished flow is consumed once.

   Passwords: an account's password lives in Supabase Auth (bcrypt, on the
   server). evtol_users.pw_hash now says where it is:
     "auth"        the password is in Supabase Auth
     "pbkdf2$..."  an account from before CHG-134; checked here once, then
                   moved into Supabase Auth and the hash cleared
     ""            no password: the account signs in with a code
   The old reversible base64 form is refused (none is left on the live
   project since 2026-12-30).

   The outside world (database, Supabase Auth, the mail service, random
   numbers, the clock) is passed in, so validation/auth-function.mjs runs
   this file under Node with stand-ins and index.ts wires the real ones.
   ===================================================================== */

export const CORS_HEADERS = Object.freeze({
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
});

export const LIMITS = Object.freeze({
  codeTtlMs: 5 * 60_000,
  flowTtlMs: 30 * 60_000,
  verifiedTtlMs: 10 * 60_000,
  resendMs: 60_000,
  maxSends: 5,
  maxAttempts: 5,
  flowsPerEmailHour: 10,
  minPassword: 8,
  maxPassword: 128,
  maxField: 120,
  maxBodyChars: 8_000,
});

/* Where an account's password lives (see the header). */
export const PW_IN_AUTH = "auth";
const PBKDF2_PREFIX = "pbkdf2$";

const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const MOBILE_RE = /^\+?[\d\s-]{7,15}$/;

export const normEmail = (s) => (typeof s === "string" ? s.trim().toLowerCase() : "");
export const validEmail = (e) => e.length <= 254 && EMAIL_RE.test(e);
const str = (s) => (typeof s === "string" ? s.trim() : "");

/* The columns the browser may see of its own account: never pw_hash, never auth_id. */
export const PROFILE_COLUMNS = Object.freeze(
  ["id", "email", "first_name", "last_name", "username", "mobile", "org", "provider", "avatar", "created_at"]);
export function publicProfile(p) {
  const out = {};
  for (const k of PROFILE_COLUMNS) out[k] = p?.[k] ?? null;
  out.has_password = !!p && (p.pw_hash === PW_IN_AUTH || String(p.pw_hash ?? "").startsWith(PBKDF2_PREFIX));
  return out;
}

/* The first address in X-Forwarded-For, if it looks like one. */
export function clientIp(headers) {
  const xf = headers.get("x-forwarded-for");
  if (!xf) return null;
  const first = xf.split(",")[0].trim();
  return /^[0-9A-Fa-f:.]{3,45}$/.test(first) ? first : null;
}

/* At most perMinute calls a minute per key; older minutes are dropped. */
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

/* Equal-length hex/base64 strings compared without an early exit. */
export function sameString(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

class Refusal extends Error {
  constructor(status, code, message, extra = {}) { super(message); this.status = status; this.code = code; this.extra = extra; }
}
const refuse = (status, code, message, extra) => { throw new Refusal(status, code, message, extra); };

/**
 * deps:
 *   ready            false when a secret is missing (every call then 503)
 *   store            auth_flows: create(row), byTicketHash(h), countSince(email, iso), bumpAttempts(id) -> n,
 *                    update(id, patch), consume(id) -> bool (true only for the call that consumed it)
 *   users            evtol_users + notifs: byEmail(e), byMobile(m), byUsername(u), byId(id), byAuthId(a),
 *                    insert(row), update(id, patch), notify(userId, {title, body, type})
 *   auth             Supabase Auth: createUser({email, password?}) -> id (throws {exists:true}),
 *                    idByEmail(e), setPassword(id, pw), passwordOk(email, pw) -> bool,
 *                    session(email) -> {access_token, refresh_token, expires_at, expires_in, token_type},
 *                    userFromToken(jwt) -> {id} | null
 *   mail             sendCode(email, code)
 *   random           code() -> "6 digits", ticket() -> url-safe string, uid() -> 8 chars
 *   hash             async (text) -> hex, keyed with a server secret
 *   legacyVerify     async (password, "pbkdf2$...") -> bool
 *   limiter          (key) -> bool   per address, best effort
 *   failLimiter      (key) -> bool   password tries per account, best effort
 *   exposeCodeFor    (email) -> bool  STAGING TESTS ONLY: true means the code is returned in the
 *                    answer instead of being emailed (index.ts allows it only for @example.test
 *                    addresses, a domain nobody can receive mail at, and only when the
 *                    AUTH_TEST_MODE secret is set)
 *   now              () -> ms
 */
export function makeHandler(deps) {
  const { store, users, auth, mail, random, hash, legacyVerify, limiter, failLimiter } = deps;
  const exposeCodeFor = deps.exposeCodeFor ?? (() => false);
  const now = deps.now ?? (() => Date.now());
  const iso = (ms) => new Date(ms).toISOString();

  const json = (status, obj) =>
    new Response(JSON.stringify(obj), { status, headers: { ...CORS_HEADERS, "Content-Type": "application/json" } });

  const ticketHash = (t) => hash(`ticket|${t}`);
  const codeHash = (t, c) => hash(`code|${t}|${c}`);

  function checkPassword(pw) {
    if (typeof pw !== "string" || pw.length < LIMITS.minPassword)
      refuse(400, "weak_password", `The password must be at least ${LIMITS.minPassword} characters.`);
    if (pw.length > LIMITS.maxPassword) refuse(400, "weak_password", "The password is too long.");
  }

  function needEmail(raw) {
    const e = normEmail(raw);
    if (!validEmail(e)) refuse(400, "bad_email", "Enter a valid email address.");
    return e;
  }

  /* The Supabase Auth user for this email, made if there is none. A
     password, when given, becomes that user's password. */
  async function ensureAuthUser(email, password) {
    try {
      return await auth.createUser({ email, password });
    } catch (e) {
      if (!e?.exists) throw e;
      const id = await auth.idByEmail(email);
      if (password) await auth.setPassword(id, password);
      return id;
    }
  }

  /* Checks a password against wherever this account keeps it, moving a
     pre-CHG-134 hash into Supabase Auth when it matches. */
  async function accountPasswordOk(profile, password) {
    const stored = String(profile.pw_hash ?? "");
    if (stored.startsWith(PBKDF2_PREFIX)) {
      if (!(await legacyVerify(password, stored))) return false;
      const authId = profile.auth_id
        ? (await auth.setPassword(profile.auth_id, password), profile.auth_id)
        : await ensureAuthUser(profile.email, password);
      await users.update(profile.id, { auth_id: authId, pw_hash: PW_IN_AUTH });
      profile.auth_id = authId; profile.pw_hash = PW_IN_AUTH;
      return true;
    }
    if (stored === PW_IN_AUTH && profile.auth_id) return auth.passwordOk(profile.email, password);
    refuse(409, "code_only", "This account has no password: it signs in with an emailed code. Use \"Continue with email\", or \"Forgot password\" to set one.");
  }

  async function startFlow(purpose, email, extra = {}) {
    const t = now();
    if ((await store.countSince(email, iso(t - 3_600_000))) >= LIMITS.flowsPerEmailHour)
      refuse(429, "too_many", "Too many codes for this email in the last hour. Try again later.");
    const ticket = random.ticket();
    const code = random.code();
    await store.create({
      ticket_hash: await ticketHash(ticket), purpose, email,
      profile_id: extra.profileId ?? null, payload: extra.payload ?? null,
      code_hash: await codeHash(ticket, code), code_sent_at: iso(t), sends: 1, attempts: 0,
      created_at: iso(t), expires_at: iso(t + LIMITS.flowTtlMs),
    });
    const out = { ticket, email, expiresIn: LIMITS.codeTtlMs / 1000, resendIn: LIMITS.resendMs / 1000 };
    if (exposeCodeFor(email)) return { ...out, testCode: code };
    try { await mail.sendCode(email, code); }
    catch { refuse(502, "mail_failed", "The code email could not be sent. Try again in a minute."); }
    return out;
  }

  async function loadFlow(ticket) {
    if (typeof ticket !== "string" || ticket.length < 20 || ticket.length > 200)
      refuse(400, "bad_ticket", "This sign-in step is not valid. Start again.");
    const row = await store.byTicketHash(await ticketHash(ticket));
    if (!row || row.used_at || now() > Date.parse(row.expires_at))
      refuse(410, "flow_expired", "This sign-in step has expired. Start again.");
    return row;
  }

  async function checkCode(row, ticket, code) {
    const clean = typeof code === "string" ? code.replace(/\D/g, "") : "";
    if (clean.length !== 6) refuse(400, "bad_code", "Enter all 6 digits.");
    if ((row.attempts ?? 0) >= LIMITS.maxAttempts)
      refuse(429, "too_many_attempts", "Too many wrong codes. Start again.");
    const n = await store.bumpAttempts(row.id);
    if (n > LIMITS.maxAttempts) refuse(429, "too_many_attempts", "Too many wrong codes. Start again.");
    if (now() > Date.parse(row.code_sent_at) + LIMITS.codeTtlMs)
      refuse(410, "code_expired", "This code has expired. Ask for a new one.");
    if (!sameString(await codeHash(ticket, clean), row.code_hash))
      refuse(400, "bad_code", "Wrong code. Try again or ask for a new one.", { attemptsLeft: Math.max(0, LIMITS.maxAttempts - n) });
  }

  async function consume(row) {
    if (!(await store.consume(row.id))) refuse(410, "flow_expired", "This sign-in step has already been used. Start again.");
  }

  async function signedIn(profile, note) {
    const session = await auth.session(profile.email);
    if (note) { try { await users.notify(profile.id, note); } catch { /* a missing note never blocks a sign-in */ } }
    return { session, profile: publicProfile(profile) };
  }

  const actions = {
    /* The sign-in window's status light: the function is up and configured. */
    async ping() { return { ok: true }; },

    async login(b) {
      const id = str(b.identifier).toLowerCase();
      if (!id) refuse(400, "missing", "Enter your email, mobile, or username.");
      if (typeof b.password !== "string" || !b.password) refuse(400, "missing", "Password is required.");
      if (failLimiter && !failLimiter(await hash(`fail|${id}`)))
        refuse(429, "too_many", "Too many sign-in attempts for this account. Wait a minute and try again.");
      const profile = (await users.byEmail(id)) ?? (await users.byMobile(id)) ?? (await users.byUsername(id));
      if (!profile) refuse(404, "no_account", "No account found with that email, mobile, or username.");
      if (!(await accountPasswordOk(profile, b.password))) refuse(401, "bad_password", "Wrong password. Please try again.");
      return startFlow("login", profile.email, { profileId: profile.id });
    },

    async register(b) {
      const email = needEmail(b.email);
      const first = str(b.firstName), last = str(b.lastName), mobile = str(b.mobile), org = str(b.org);
      if (!first) refuse(400, "missing", "First name is required.");
      if (!last) refuse(400, "missing", "Last name is required.");
      if ([first, last, org].some((s) => s.length > LIMITS.maxField)) refuse(400, "too_long", "A field is too long.");
      if (mobile && !MOBILE_RE.test(mobile)) refuse(400, "bad_mobile", "Enter a valid mobile number.");
      if (await users.byEmail(email)) refuse(409, "exists", "An account with this email already exists. Please log in.");
      return startFlow("register", email, { payload: { first_name: first, last_name: last, mobile: mobile || null, org: org || null } });
    },

    async email(b) {
      return startFlow("email", needEmail(b.email));
    },

    async reset(b) {
      const email = needEmail(b.email);
      const profile = await users.byEmail(email);
      if (!profile) refuse(404, "no_account", "No account found with that email.");
      return startFlow("reset", email, { profileId: profile.id });
    },

    async resend(b) {
      const row = await loadFlow(b.ticket);
      if (row.verified_at) refuse(409, "already_verified", "This code is already confirmed.");
      const wait = Date.parse(row.code_sent_at) + LIMITS.resendMs - now();
      if (wait > 0) refuse(429, "wait", "Wait before asking for another code.", { retryIn: Math.ceil(wait / 1000) });
      if ((row.sends ?? 0) >= LIMITS.maxSends) refuse(429, "too_many", "Too many codes for this step. Start again.");
      const code = random.code();
      await store.update(row.id, { code_hash: await codeHash(b.ticket, code), code_sent_at: iso(now()), sends: (row.sends ?? 0) + 1 });
      const out = { email: row.email, expiresIn: LIMITS.codeTtlMs / 1000, resendIn: LIMITS.resendMs / 1000 };
      if (exposeCodeFor(row.email)) return { ...out, testCode: code };
      try { await mail.sendCode(row.email, code); }
      catch { refuse(502, "mail_failed", "The code email could not be sent. Try again in a minute."); }
      return out;
    },

    async finish(b) {
      const row = await loadFlow(b.ticket);
      if (row.purpose === "register") checkPassword(b.password);
      if (row.verified_at) refuse(409, "already_verified", "This code is already confirmed.");
      await checkCode(row, b.ticket, b.code);

      if (row.purpose === "reset") {
        await store.update(row.id, { verified_at: iso(now()) });
        return { verified: true };
      }
      await consume(row);

      if (row.purpose === "login") {
        const profile = await users.byId(row.profile_id);
        if (!profile?.auth_id) refuse(410, "flow_expired", "Start again.");
        return signedIn(profile, { title: "Login Successful", body: `Welcome back, ${profile.first_name || "there"}!`, type: "success" });
      }

      if (row.purpose === "register") {
        if (await users.byEmail(row.email)) refuse(409, "exists", "An account with this email already exists. Please log in.");
        const p = row.payload ?? {};
        const authId = await ensureAuthUser(row.email, b.password);
        const profile = {
          id: random.uid(), email: row.email,
          first_name: p.first_name ?? "", last_name: p.last_name ?? "",
          username: `${p.first_name ?? ""}${p.last_name ?? ""}`.toLowerCase().replace(/\s/g, ""),
          mobile: p.mobile ?? null, org: p.org ?? null, pw_hash: PW_IN_AUTH, provider: null,
          avatar: (p.first_name || row.email)[0].toUpperCase(), created_at: iso(now()), auth_id: authId,
        };
        await users.insert(profile);
        return signedIn(profile, { title: "Welcome to eVTOL Sizer!", body: `Hi ${profile.first_name}, your account is ready.`, type: "success" });
      }

      if (row.purpose === "email") {
        let profile = await users.byEmail(row.email);
        if (!profile) {
          const parts = row.email.split("@")[0].replace(/[._]/g, " ").split(" ");
          profile = {
            id: random.uid(), email: row.email, first_name: parts[0] || "", last_name: parts[1] || "",
            username: row.email.split("@")[0], mobile: null, org: null, pw_hash: "", provider: "email",
            avatar: (parts[0] || "E")[0].toUpperCase(), created_at: iso(now()), auth_id: await ensureAuthUser(row.email),
          };
          await users.insert(profile);
        } else if (!profile.auth_id) {
          profile.auth_id = await ensureAuthUser(row.email);
          await users.update(profile.id, { auth_id: profile.auth_id });
        }
        return signedIn(profile, { title: "Login Successful", body: `Welcome, ${profile.first_name || "there"}!`, type: "success" });
      }
      refuse(400, "bad_flow", "Start again.");
    },

    async "set-password"(b) {
      const row = await loadFlow(b.ticket);
      if (row.purpose !== "reset" || !row.verified_at || now() > Date.parse(row.verified_at) + LIMITS.verifiedTtlMs)
        refuse(410, "flow_expired", "Confirm the emailed code again.");
      checkPassword(b.password);
      await consume(row);
      const profile = await users.byId(row.profile_id);
      if (!profile) refuse(404, "no_account", "Account not found.");
      const authId = await ensureAuthUser(profile.email, b.password);
      await users.update(profile.id, { auth_id: authId, pw_hash: PW_IN_AUTH });
      try { await users.notify(profile.id, { title: "Password Reset", body: "Your password has been reset successfully.", type: "success" }); } catch { /* note only */ }
      return { ok: true };
    },

    async "change-password"(b, req) {
      const m = /^Bearer\s+(.+)$/i.exec(req.headers.get("authorization") ?? "");
      const user = m ? await auth.userFromToken(m[1]) : null;
      if (!user?.id) refuse(401, "signed_out", "Sign in again to change your password.");
      const profile = await users.byAuthId(user.id);
      if (!profile) refuse(404, "no_account", "Account not found.");
      if (typeof b.oldPassword !== "string" || !b.oldPassword) refuse(400, "missing", "Enter your current password.");
      checkPassword(b.password);
      if (failLimiter && !failLimiter(await hash(`fail|${profile.email}`)))
        refuse(429, "too_many", "Too many attempts. Wait a minute and try again.");
      if (!(await accountPasswordOk(profile, b.oldPassword))) refuse(401, "bad_password", "Current password is incorrect.");
      await auth.setPassword(profile.auth_id, b.password);
      try { await users.notify(profile.id, { title: "Password Changed", body: "Your password has been updated successfully.", type: "success" }); } catch { /* note only */ }
      return { ok: true };
    },
  };

  return async function handle(req) {
    if (req.method === "OPTIONS") return new Response("ok", { headers: CORS_HEADERS });
    if (req.method !== "POST") return json(405, { error: { code: "method", message: "Use POST." } });
    if (!deps.ready) return json(503, { error: { code: "not_configured", message: "Sign-in is not configured on the server." } });

    const ip = clientIp(req.headers);
    if (ip && limiter && !limiter(await hash(`ip|${ip}`)))
      return json(429, { error: { code: "too_many", message: "Too many requests from this address. Wait a minute and try again." } });

    const text = await req.text();
    if (text.length > LIMITS.maxBodyChars) return json(413, { error: { code: "too_large", message: "The request is too large." } });
    let body;
    try { body = JSON.parse(text); } catch { return json(400, { error: { code: "not_json", message: "The request is not JSON." } }); }
    const act = body && typeof body === "object" && Object.hasOwn(actions, body.action) ? actions[body.action] : null;
    if (!act) return json(400, { error: { code: "bad_action", message: "Unknown action." } });

    try {
      return json(200, await act(body, req));
    } catch (e) {
      if (e instanceof Refusal) return json(e.status, { error: { code: e.code, message: e.message, ...e.extra } });
      return json(500, { error: { code: "server", message: "Sign-in failed on the server. Try again." } });
    }
  };
}
