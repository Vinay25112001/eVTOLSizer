/* =====================================================================
   THE SIGN-IN SERVER: EVERY RULE, AND EVERY RULE ABLE TO FAIL
   =====================================================================
   Until CHG-134 every sign-in check ran in the browser: the page read
   account rows with their password hashes, compared them itself, and made
   and checked the emailed code itself. CHG-134 moved all of it into the
   Supabase Edge Function auth (supabase/functions/auth). This gate runs
   that function under Node:

   A. handler.js against an in-memory database, mailbox and Supabase Auth:
      passwords, codes, tickets, limits, resets, the move of pre-CHG-134
      hashes into Supabase Auth, and what the browser is told.
   B. pbkdf2.js against Node's own PBKDF2 (OpenSSL), in the format the site
      wrote before CHG-134: pbkdf2$210000$<16-byte salt>$<32-byte key>.
   C. index.ts, bundled with a stand-in Deno and supabase-js: it refuses to
      run without its secrets, returns a code only with AUTH_TEST_MODE and
      only to @example.test, and sends EmailJS the private key.
   D. src/lib/auth-api.js, the browser side: the saved session, renewing
      the token, and the calls.
   E. src/: no code, hash or mail key is handled in the page any more, and
      every database call carries the user's token.
   Then each entry of MUTANTS breaks one rule in a copy of the function;
   every one must make at least one check of A-C fail.
   ===================================================================== */
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHmac, randomBytes, pbkdf2Sync } from "node:crypto";
import { build } from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const FN = "supabase/functions/auth";
const read = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

let passes = 0;
const fails = [];
const check = (ok, label, detail) => {
  console.log((ok ? "  PASS  " : "  FAIL  ") + label);
  if (detail) console.log("          " + detail);
  if (ok) passes++; else fails.push(label);
};
class Miss extends Error {}
const expect = (ok, why) => { if (!ok) throw new Miss(why); };

console.log("SIGN-IN SERVER GATE (CHG-134)");
console.log("=".repeat(78));

const TMP = mkdtempSync(join(ROOT, "node_modules", ".authfn-"));
let nLoad = 0;
async function load(handlerSrc, pbkdf2Src) {
  const d = join(TMP, `h${++nLoad}`);
  mkdirSync(d);
  writeFileSync(join(d, "handler.js"), handlerSrc);
  writeFileSync(join(d, "pbkdf2.js"), pbkdf2Src);
  return { H: await import(pathToFileURL(join(d, "handler.js")).href), P: await import(pathToFileURL(join(d, "pbkdf2.js")).href) };
}

/* the hash format the site wrote before CHG-134 (src/lib/password.js, removed by CHG-134) */
const oldHash = (pw, iterations = 210_000) => {
  const salt = randomBytes(16);
  return `pbkdf2$${iterations}$${salt.toString("base64")}$${pbkdf2Sync(pw, salt, iterations, 32, "sha256").toString("base64")}`;
};
const LEGACY_PW = "legacy pass 9", LEGACY_HASH = oldHash(LEGACY_PW);
const A_PW = "correct horse 1";
const MIN = 60_000;

/* ── A world: database, Supabase Auth and mailbox, all in memory ──────── */
function world(H, P, opts = {}) {
  let t = Date.parse("2026-12-30T12:00:00Z");
  let seq = 0;
  const iso = (ms) => new Date(ms).toISOString();
  const flows = [], mails = [], notes = [], sessions = [];
  let barrier = 0;
  const waiting = [];
  const users = [
    { id: "ada00001", email: "ada@mail.test", first_name: "Ada", last_name: "Byron", username: "adabyron", mobile: "+15550001",
      org: null, pw_hash: "auth", provider: null, avatar: "A", created_at: iso(t - 1e9), auth_id: "auth-A" },
    { id: "leg00001", email: "leg@mail.test", first_name: "Leg", last_name: "Acy", username: "legacy", mobile: null,
      org: null, pw_hash: LEGACY_HASH, provider: null, avatar: "L", created_at: iso(t - 1e9), auth_id: null },
    { id: "goo00001", email: "goo@mail.test", first_name: "Goo", last_name: "", username: "goo", mobile: null,
      org: null, pw_hash: "", provider: "google", avatar: "G", created_at: iso(t - 1e9), auth_id: null },
  ];
  const authUsers = new Map([["auth-A", { email: "ada@mail.test", password: A_PW }]]);
  const find = (k, v) => users.find((u) => u[k] === v) ?? null;
  const deps = {
    ready: opts.ready ?? true,
    now: () => t,
    store: {
      create: async (row) => { flows.push({ id: `f${++seq}`, used_at: null, verified_at: null, ...row }); },
      /* a copy, as a database returns; with a barrier, nobody gets the row
         until that many callers are asking for it at once */
      byTicketHash: async (h) => {
        if (barrier) await new Promise((r) => { waiting.push(r); if (waiting.length >= barrier) { barrier = 0; waiting.splice(0).forEach((f) => f()); } });
        const f = flows.find((x) => x.ticket_hash === h);
        return f ? { ...f } : null;
      },
      countSince: async (email, since) => flows.filter((f) => f.email === email && f.created_at >= since).length,
      bumpAttempts: async (id) => { const f = flows.find((x) => x.id === id); f.attempts = (f.attempts ?? 0) + 1; return f.attempts; },
      update: async (id, patch) => { Object.assign(flows.find((x) => x.id === id), patch); },
      consume: async (id) => { const f = flows.find((x) => x.id === id); if (f.used_at) return false; f.used_at = iso(t); return true; },
    },
    users: {
      byEmail: async (e) => { if (opts.crash) throw new Error("database password=hunter2 failed"); return find("email", e); },
      byMobile: async (m) => find("mobile", m), byUsername: async (u) => find("username", u),
      byId: async (id) => find("id", id), byAuthId: async (a) => find("auth_id", a),
      insert: async (row) => { users.push({ ...row }); },
      update: async (id, patch) => { Object.assign(find("id", id), patch); },
      notify: async (userId, n) => { notes.push({ userId, ...n }); },
    },
    auth: {
      createUser: async ({ email, password }) => {
        for (const u of authUsers.values()) if (u.email === email) throw { exists: true };
        const id = `auth-${++seq}`;
        authUsers.set(id, { email, password: password ?? null });
        return id;
      },
      idByEmail: async (email) => [...authUsers].find(([, u]) => u.email === email)?.[0],
      setPassword: async (id, pw) => { authUsers.get(id).password = pw; },
      passwordOk: async (email, pw) => [...authUsers.values()].some((u) => u.email === email && !!u.password && u.password === pw),
      session: async (email) => {
        const s = { access_token: `at-${++seq}`, refresh_token: `rt-${seq}`, expires_at: Math.floor(t / 1000) + 3600, expires_in: 3600, token_type: "bearer" };
        sessions.push({ email, ...s });
        return s;
      },
      userFromToken: async (jwt) => {
        const s = sessions.find((x) => x.access_token === jwt);
        const id = s && [...authUsers].find(([, u]) => u.email === s.email)?.[0];
        return id ? { id } : null;
      },
    },
    mail: { sendCode: async (email, code) => { if (opts.mailFails) throw new Error("EmailJS 400"); mails.push({ email, code }); } },
    random: {
      code: () => String(100000 + ((++seq * 7919) % 900000)),
      ticket: () => randomBytes(32).toString("base64url"),
      uid: () => `n${String(++seq).padStart(7, "0")}`,
    },
    hash: async (s) => createHmac("sha256", "gate-pepper").update(s).digest("hex"),
    legacyVerify: P.verifyPbkdf2,
    limiter: opts.limiter ?? (() => true),
    failLimiter: opts.failLimiter ?? (() => true),
    exposeCodeFor: opts.expose,
  };
  const fn = H.makeHandler(deps);
  const call = async (body, { method = "POST", headers = {}, raw } = {}) => {
    const init = { method, headers: { "content-type": "application/json", ...headers } };
    if (method === "POST") init.body = raw ?? JSON.stringify(body);
    const r = await fn(new Request("https://fn.test/functions/v1/auth", init));
    const text = await r.text();
    let j = null;
    try { j = JSON.parse(text); } catch { j = null; }
    return { status: r.status, j, text, headers: r.headers };
  };
  const code = () => mails.at(-1)?.code;
  const wrong = (c) => String((Number(c) + 1) % 1_000_000).padStart(6, "0");
  return { deps, call, flows, users, authUsers, mails, notes, sessions, code, wrong, tick: (ms) => { t += ms; }, find, barrier: (n) => { barrier = n; } };
}
const err = (r) => r.j?.error?.code;

/* ── A. the handler's rules ───────────────────────────────────────────── */
const SCENARIOS = [
  ["a wrong password gets no code; the right one gets a code by mail, none in the answer", async (H, P) => {
    const w = world(H, P);
    const bad = await w.call({ action: "login", identifier: "ada@mail.test", password: "nope" });
    expect(bad.status === 401 && err(bad) === "bad_password" && w.mails.length === 0 && w.flows.length === 0, `wrong password: ${bad.status} ${err(bad)}, ${w.mails.length} mails`);
    const ok = await w.call({ action: "login", identifier: " ADA@mail.test ", password: A_PW });
    expect(ok.status === 200 && typeof ok.j.ticket === "string" && ok.j.ticket.length >= 40, `right password: ${ok.status} ${ok.text.slice(0, 80)}`);
    expect(w.mails.length === 1 && w.mails[0].email === "ada@mail.test" && /^\d{6}$/.test(w.code()), "one 6-digit code mailed to the account");
    expect(!("testCode" in ok.j) && !ok.text.includes(w.code()), "the code is in the answer");
    return `401 then 200; code mailed, ${Object.keys(ok.j).join("/")} answered`;
  }],
  ["the same account is found by mobile and by username", async (H, P) => {
    const w = world(H, P);
    const m = await w.call({ action: "login", identifier: "+15550001", password: A_PW });
    const u = await w.call({ action: "login", identifier: "AdaByron", password: A_PW });
    expect(m.status === 200 && u.status === 200 && w.mails.every((x) => x.email === "ada@mail.test") && w.mails.length === 2, `${m.status} ${u.status}`);
    const none = await w.call({ action: "login", identifier: "nobody", password: "x" });
    expect(none.status === 404 && err(none) === "no_account", `unknown: ${none.status}`);
    return "mobile 200, username 200, unknown 404";
  }],
  ["the store keeps hashes only: no ticket and no code is stored", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "login", identifier: "ada@mail.test", password: A_PW });
    const stored = JSON.stringify(w.flows);
    expect(!stored.includes(r.j.ticket) && !stored.includes(w.code()), "the ticket or the code is stored as it is");
    expect(/^[0-9a-f]{64}$/.test(w.flows[0].ticket_hash) && /^[0-9a-f]{64}$/.test(w.flows[0].code_hash), "the hashes are not keyed hashes");
    expect(w.flows[0].ticket_hash !== w.flows[0].code_hash, "one hash for both");
    return "ticket_hash and code_hash are 64-hex HMACs; neither value appears";
  }],
  ["a wrong code is refused with the tries left; five wrong codes end the step, the right one then too", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "login", identifier: "ada@mail.test", password: A_PW });
    const c = w.code(), left = [];
    for (let i = 0; i < 5; i++) {
      const x = await w.call({ action: "finish", ticket: r.j.ticket, code: w.wrong(c) });
      expect(x.status === 400 && err(x) === "bad_code", `wrong code ${i + 1}: ${x.status} ${err(x)}`);
      left.push(x.j.error.attemptsLeft);
    }
    expect(left.join() === "4,3,2,1,0", `tries left ${left.join()}`);
    const late = await w.call({ action: "finish", ticket: r.j.ticket, code: c });
    expect(late.status === 429 && err(late) === "too_many_attempts" && !late.j.session, `right code after five wrong: ${late.status} ${err(late)}`);
    const short = await w.call({ action: "finish", ticket: (await w.call({ action: "email", email: "z@mail.test" })).j.ticket, code: "12" });
    expect(short.status === 400 && err(short) === "bad_code", "a short code");
    /* six wrong codes sent at the same moment all read the step before any is
       counted; the count the database returns still stops the sixth */
    const r2 = await w.call({ action: "email", email: "race@mail.test" });
    const c2 = w.code();
    w.barrier(6);
    const burst = await Promise.all(Array.from({ length: 6 }, () => w.call({ action: "finish", ticket: r2.j.ticket, code: w.wrong(c2) })));
    const tooMany = burst.filter((x) => x.status === 429 && err(x) === "too_many_attempts").length;
    expect(tooMany === 1 && burst.filter((x) => x.status === 400).length === 5, `six at once: ${burst.map((x) => x.status).join(",")}`);
    return `tries left ${left.join()}, then 429 for the right code; six at once: five 400, one 429`;
  }],
  ["the right code signs in once, with the profile but never pw_hash or auth_id", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "login", identifier: "ada@mail.test", password: A_PW });
    const f = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    expect(f.status === 200 && f.j.session?.access_token && f.j.session?.refresh_token, `finish: ${f.status} ${f.text.slice(0, 80)}`);
    const keys = Object.keys(f.j.profile).sort().join();
    expect(keys === [...H.PROFILE_COLUMNS, "has_password"].sort().join(), `profile keys ${keys}`);
    expect(!/pw_hash|auth_id|auth-A/.test(f.text) && f.j.profile.has_password === true && f.j.profile.id === "ada00001", "the answer shows the password column, the auth id or a wrong profile");
    const again = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    expect(again.status === 410 && !again.j.session, `the same ticket again: ${again.status}`);
    expect(w.notes.some((n) => n.userId === "ada00001" && /Login/.test(n.title)), "no sign-in note");
    return `session + ${keys.split(",").length} profile fields; reuse 410`;
  }],
  ["a code is refused after 5 minutes, a step after 30, a made-up ticket at once", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "login", identifier: "ada@mail.test", password: A_PW });
    w.tick(5 * MIN + 1000);
    const old = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    expect(old.status === 410 && err(old) === "code_expired", `a 5-minute-old code: ${old.status} ${err(old)}`);
    const re = await w.call({ action: "resend", ticket: r.j.ticket });
    const ok = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    expect(re.status === 200 && ok.status === 200, `a fresh code after it: ${re.status} ${ok.status}`);
    const r2 = await w.call({ action: "email", email: "z@mail.test" });
    w.tick(30 * MIN + 1000);
    const dead = await w.call({ action: "finish", ticket: r2.j.ticket, code: w.code() });
    expect(dead.status === 410 && err(dead) === "flow_expired", `a 30-minute-old step: ${dead.status} ${err(dead)}`);
    const fake = await w.call({ action: "finish", ticket: randomBytes(32).toString("base64url"), code: "123456" });
    const junk = await w.call({ action: "finish", ticket: "short", code: "123456" });
    expect(fake.status === 410 && junk.status === 400, `made-up tickets: ${fake.status} ${junk.status}`);
    return "410 code_expired, then a resent code works; 410 flow_expired; made-up 410/400";
  }],
  ["resend waits 60 s, gives at most 5 codes a step, and only the newest code works", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "email", email: "z@mail.test" });
    const c1 = w.code();
    const soon = await w.call({ action: "resend", ticket: r.j.ticket });
    expect(soon.status === 429 && err(soon) === "wait" && soon.j.error.retryIn === 60 && w.mails.length === 1, `resend at once: ${soon.status} ${soon.j?.error?.retryIn}`);
    let n = 1;
    for (; n < 5; n++) { w.tick(61_000); const x = await w.call({ action: "resend", ticket: r.j.ticket }); expect(x.status === 200, `resend ${n}: ${x.status}`); }
    w.tick(61_000);
    const sixth = await w.call({ action: "resend", ticket: r.j.ticket });
    expect(sixth.status === 429 && err(sixth) === "too_many" && w.mails.length === 5, `a sixth code: ${sixth.status}, ${w.mails.length} mails`);
    const stale = await w.call({ action: "finish", ticket: r.j.ticket, code: c1 });
    expect(stale.status === 400 && c1 !== w.code(), `the first code after four more: ${stale.status}`);
    const ok = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    expect(ok.status === 200, `the newest: ${ok.status}`);
    return "429 retryIn 60; 5 codes then 429; old code 400, newest 200";
  }],
  ["a pre-CHG-134 hash is checked once and moved into Supabase Auth; a wrong password moves nothing", async (H, P) => {
    const w = world(H, P);
    const bad = await w.call({ action: "login", identifier: "leg@mail.test", password: "legacy pass 8" });
    const L = w.find("id", "leg00001");
    expect(bad.status === 401 && L.pw_hash === LEGACY_HASH && !L.auth_id && w.authUsers.size === 1, `wrong: ${bad.status}, pw_hash ${L.pw_hash.slice(0, 12)}, ${w.authUsers.size} auth users`);
    const ok = await w.call({ action: "login", identifier: "leg@mail.test", password: LEGACY_PW });
    expect(ok.status === 200 && L.pw_hash === "auth" && L.auth_id && w.authUsers.get(L.auth_id)?.password === LEGACY_PW, `right: ${ok.status}, pw_hash ${L.pw_hash}`);
    const again = await w.call({ action: "login", identifier: "leg@mail.test", password: LEGACY_PW });
    const wrongNow = await w.call({ action: "login", identifier: "leg@mail.test", password: "legacy pass 8" });
    expect(again.status === 200 && wrongNow.status === 401, `after the move: ${again.status} ${wrongNow.status}`);
    const b64 = world(H, P); b64.find("id", "leg00001").pw_hash = Buffer.from(LEGACY_PW).toString("base64");
    const rev = await b64.call({ action: "login", identifier: "leg@mail.test", password: LEGACY_PW });
    expect(rev.status !== 200 && b64.mails.length === 0, `the old reversible base64 form: ${rev.status}`);
    return "401 leaves the hash; 200 moves it (pw_hash 'auth'); base64 form refused";
  }],
  ["an account with no password is told to use an emailed code, and gets none", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "login", identifier: "goo@mail.test", password: "anything at all" });
    expect(r.status === 409 && err(r) === "code_only" && w.mails.length === 0, `${r.status} ${err(r)}`);
    return "409 code_only";
  }],
  ["register: a used email is refused; finishing needs the code and an 8+ character password", async (H, P) => {
    const w = world(H, P);
    const used = await w.call({ action: "register", firstName: "A", lastName: "B", email: "ADA@mail.test" });
    expect(used.status === 409 && err(used) === "exists" && w.mails.length === 0, `used email: ${used.status}`);
    const miss = await w.call({ action: "register", firstName: "", lastName: "B", email: "new@mail.test" });
    const badMail = await w.call({ action: "register", firstName: "N", lastName: "B", email: "not-an-email" });
    expect(miss.status === 400 && badMail.status === 400 && err(badMail) === "bad_email", `missing name ${miss.status}, bad email ${badMail.status}`);
    const r = await w.call({ action: "register", firstName: " Nia ", lastName: "Bell", email: "new@mail.test", mobile: "+1 555 0002", org: "WSU" });
    expect(r.status === 200 && w.users.length === 3 && w.mails.length === 1, `start: ${r.status}, ${w.users.length} accounts before the code`);
    const noPw = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    const shortPw = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code(), password: "seven77" });
    expect(noPw.status === 400 && shortPw.status === 400 && err(shortPw) === "weak_password" && w.users.length === 3, `no/short password: ${noPw.status} ${shortPw.status}`);
    const wrongCode = await w.call({ action: "finish", ticket: r.j.ticket, code: w.wrong(w.code()), password: "a good password" });
    expect(wrongCode.status === 400 && w.users.length === 3 && w.authUsers.size === 1, "an account made with a wrong code");
    const ok = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code(), password: "a good password" });
    const N = w.find("email", "new@mail.test");
    expect(ok.status === 200 && N && N.pw_hash === "auth" && N.first_name === "Nia" && N.org === "WSU" && w.authUsers.get(N.auth_id)?.password === "a good password",
      `finish: ${ok.status}, ${JSON.stringify(N)?.slice(0, 90)}`);
    expect(ok.j.profile.has_password === true && /^[0-9a-z]{8}$|^n\d{7}$/.test(N.id), "the new account's id or password flag");
    return "409 used, 400 weak, 200 with the account and its Supabase Auth password";
  }],
  ["the emailed-code way in: a new address gets an account with no password, an old one keeps its own", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "email", email: "Fresh.Person@mail.test" });
    const f = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    const F = w.find("email", "fresh.person@mail.test");
    expect(f.status === 200 && F && F.pw_hash === "" && F.provider === "email" && F.auth_id && f.j.profile.has_password === false, `new: ${f.status} ${JSON.stringify(F)?.slice(0, 80)}`);
    const g = await w.call({ action: "email", email: "goo@mail.test" });
    const gf = await w.call({ action: "finish", ticket: g.j.ticket, code: w.code() });
    const G = w.find("id", "goo00001");
    expect(gf.status === 200 && gf.j.profile.id === "goo00001" && G.auth_id && w.users.length === 4, `old: ${gf.status}, ${w.users.length} accounts`);
    return "new account without a password; the old account signed in as itself";
  }],
  ["a reset code alone signs nobody in; the new password needs the confirmed code, within 10 minutes, once", async (H, P) => {
    const w = world(H, P);
    const none = await w.call({ action: "reset", email: "nobody@mail.test" });
    expect(none.status === 404 && w.mails.length === 0, `no account: ${none.status}`);
    const r = await w.call({ action: "reset", email: "ada@mail.test" });
    const early = await w.call({ action: "set-password", ticket: r.j.ticket, password: "brand new pass" });
    expect(early.status === 410 && w.authUsers.get("auth-A").password === A_PW, `before the code: ${early.status}`);
    const v = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    expect(v.status === 200 && v.j.verified === true && !v.j.session && !v.text.includes("access_token"), `the code: ${v.status} ${v.text.slice(0, 60)}`);
    const twice = await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() });
    expect(twice.status === 409, `the code again: ${twice.status}`);
    const weak = await w.call({ action: "set-password", ticket: r.j.ticket, password: "short" });
    const ok = await w.call({ action: "set-password", ticket: r.j.ticket, password: "brand new pass" });
    expect(weak.status === 400 && ok.status === 200 && w.authUsers.get("auth-A").password === "brand new pass", `set: ${weak.status} ${ok.status}`);
    const reuse = await w.call({ action: "set-password", ticket: r.j.ticket, password: "another new one" });
    expect(reuse.status === 410 && w.authUsers.get("auth-A").password === "brand new pass", `the same step again: ${reuse.status}`);
    const r2 = await w.call({ action: "reset", email: "goo@mail.test" });
    await w.call({ action: "finish", ticket: r2.j.ticket, code: w.code() });
    w.tick(10 * MIN + 1000);
    const late = await w.call({ action: "set-password", ticket: r2.j.ticket, password: "brand new pass" });
    expect(late.status === 410 && !w.find("id", "goo00001").auth_id, `11 minutes after the code: ${late.status}`);
    const r3 = await w.call({ action: "reset", email: "goo@mail.test" });
    await w.call({ action: "finish", ticket: r3.j.ticket, code: w.code() });
    const set3 = await w.call({ action: "set-password", ticket: r3.j.ticket, password: "first password" });
    const G = w.find("id", "goo00001");
    expect(set3.status === 200 && G.pw_hash === "auth" && w.authUsers.get(G.auth_id)?.password === "first password", "a code-only account given its first password");
    return "404; 410 before; verified without a session; 200 once; 410 after 10 min";
  }],
  ["changing a password needs the user's own token and the current password", async (H, P) => {
    const w = world(H, P);
    const r = await w.call({ action: "login", identifier: "ada@mail.test", password: A_PW });
    const s = (await w.call({ action: "finish", ticket: r.j.ticket, code: w.code() })).j.session;
    const anon = await w.call({ action: "change-password", oldPassword: A_PW, password: "next password 2" });
    const forged = await w.call({ action: "change-password", oldPassword: A_PW, password: "next password 2" }, { headers: { authorization: "Bearer at-999" } });
    expect(anon.status === 401 && forged.status === 401 && w.authUsers.get("auth-A").password === A_PW, `no token ${anon.status}, made-up token ${forged.status}`);
    const wrongOld = await w.call({ action: "change-password", oldPassword: "nope", password: "next password 2" }, { headers: { authorization: `Bearer ${s.access_token}` } });
    expect(wrongOld.status === 401 && err(wrongOld) === "bad_password" && w.authUsers.get("auth-A").password === A_PW, `wrong current: ${wrongOld.status}`);
    const ok = await w.call({ action: "change-password", oldPassword: A_PW, password: "next password 2" }, { headers: { authorization: `Bearer ${s.access_token}` } });
    expect(ok.status === 200 && w.authUsers.get("auth-A").password === "next password 2", `right: ${ok.status}`);
    return "401 without a token, 401 with a made-up one, 401 wrong current, 200";
  }],
  ["one email starts at most 10 steps an hour", async (H, P) => {
    const w = world(H, P);
    for (let i = 0; i < 10; i++) expect((await w.call({ action: "email", email: "z@mail.test" })).status === 200, `start ${i + 1}`);
    const eleventh = await w.call({ action: "email", email: "z@mail.test" });
    const other = await w.call({ action: "email", email: "y@mail.test" });
    expect(eleventh.status === 429 && other.status === 200, `11th ${eleventh.status}, another address ${other.status}`);
    w.tick(61 * MIN);
    expect((await w.call({ action: "email", email: "z@mail.test" })).status === 200, "an hour later");
    return "10 then 429; another address and an hour later 200";
  }],
  ["mail that cannot be sent is told, not taken for sent", async (H, P) => {
    const w = world(H, P, { mailFails: true });
    const r = await w.call({ action: "login", identifier: "ada@mail.test", password: A_PW });
    expect(r.status === 502 && err(r) === "mail_failed", `${r.status} ${err(r)}`);
    return "502 mail_failed";
  }],
  ["the test hook gives the code only where it is allowed, and then mails nothing", async (H, P) => {
    const w = world(H, P, { expose: (e) => e.endsWith("@example.test") });
    const t = await w.call({ action: "email", email: "probe@example.test" });
    expect(t.status === 200 && /^\d{6}$/.test(t.j.testCode) && w.mails.length === 0, `@example.test: ${t.text.slice(0, 80)}`);
    const f = await w.call({ action: "finish", ticket: t.j.ticket, code: t.j.testCode });
    expect(f.status === 200, `its code works: ${f.status}`);
    const m = await w.call({ action: "email", email: "real@mail.test" });
    expect(m.status === 200 && !("testCode" in m.j) && w.mails.length === 1, `another address: ${m.text.slice(0, 80)}`);
    const off = world(H, P);
    const o = await off.call({ action: "email", email: "probe@example.test" });
    expect(!("testCode" in o.j) && off.mails.length === 1, "with no hook, the code is answered");
    return "testCode only for the allowed address; mailed otherwise";
  }],
  ["the door: CORS, POST only, 503 unconfigured, junk 400, unknown action 400, huge 413, a crash 500 that says nothing", async (H, P) => {
    const w = world(H, P);
    const o = await w.call(null, { method: "OPTIONS" });
    const g = await w.call(null, { method: "GET" });
    expect(o.status === 200 && /authorization/i.test(o.headers.get("access-control-allow-headers") ?? "") && g.status === 405, `OPTIONS ${o.status}, GET ${g.status}`);
    const off = world(H, P, { ready: false });
    const u = await off.call({ action: "ping" });
    expect(u.status === 503 && err(u) === "not_configured", `unconfigured: ${u.status}`);
    const junk = await w.call(null, { raw: "{not json" });
    const unk = await w.call({ action: "makeAdmin" });
    const proto = await w.call({ action: "constructor" });
    const big = await w.call({ action: "ping", pad: "x".repeat(9000) });
    expect(junk.status === 400 && unk.status === 400 && proto.status === 400 && big.status === 413, `junk ${junk.status}, unknown ${unk.status}, constructor ${proto.status}, big ${big.status}`);
    const c = world(H, P, { crash: true });
    const x = await c.call({ action: "reset", email: "ada@mail.test" });
    expect(x.status === 500 && err(x) === "server" && !/hunter2|database/.test(x.text), `crash: ${x.status} ${x.text.slice(0, 80)}`);
    const p = await w.call({ action: "ping" });
    expect(p.status === 200 && p.j.ok === true, `ping ${p.status}`);
    return "200/405/503/400/400/400/413/500, ping 200";
  }],
  ["per-address and per-account limits answer 429", async (H, P) => {
    const ip = world(H, P, { limiter: () => false });
    const a = await ip.call({ action: "ping" }, { headers: { "x-forwarded-for": "203.0.113.9, 10.0.0.1" } });
    const acct = world(H, P, { failLimiter: () => false });
    const b = await acct.call({ action: "login", identifier: "ada@mail.test", password: A_PW });
    expect(a.status === 429 && b.status === 429 && acct.mails.length === 0, `address ${a.status}, account ${b.status}`);
    const L = H.makeLimiter({ perMinute: 2, now: () => 0 });
    expect(L("k") && L("k") && !L("k") && L("other"), "makeLimiter counts per key");
    return "429 and 429; makeLimiter 2 a minute per key";
  }],
];

async function runScenarios(H, P) {
  const out = [];
  for (const [label, fn] of SCENARIOS) {
    try { out.push({ label, ok: true, detail: await fn(H, P) }); }
    catch (e) { out.push({ label, ok: false, detail: e instanceof Miss ? e.message : `threw: ${String(e?.message ?? e).slice(0, 120)}` }); }
  }
  return out;
}

/* ── B. pbkdf2.js against OpenSSL's PBKDF2 ────────────────────────────── */
async function pbkdf2Checks(P) {
  const out = [];
  const add = (label, ok, detail) => out.push({ label, ok, detail });
  const h = oldHash("Tr0ub4dor&3");
  const fast = oldHash("Tr0ub4dor&3", 1000);
  add("pbkdf2.js accepts a hash in the site's old format made by OpenSSL, and refuses the wrong password",
    (await P.verifyPbkdf2("Tr0ub4dor&3", h)) && !(await P.verifyPbkdf2("Tr0ub4dor&4", h)) && (await P.verifyPbkdf2("Tr0ub4dor&3", fast))
      && !(await P.verifyPbkdf2("", h)), `${h.split("$").map((x, i) => (i < 2 ? x : `${x.length} chars`)).join("$")}`);
  const [, it, salt, key] = h.split("$");
  const tampered = [`pbkdf2$${Number(it) - 1}$${salt}$${key}`, `pbkdf2$${it}$${salt}$${key.slice(0, -4)}AAA=`, `pbkdf2$3000000$${salt}$${key}`,
    `pbkdf2$0$${salt}$${key}`, `pbkdf2$${it}$${salt}`, `scrypt$${it}$${salt}$${key}`, Buffer.from("Tr0ub4dor&3").toString("base64"), "", "pbkdf2$1$!!$!!"];
  const res = [];
  for (const x of tampered) res.push(await P.verifyPbkdf2("Tr0ub4dor&3", x).catch(() => "threw"));
  add("a changed count, key or form, or the old base64, is refused (false, not an error)",
    res.every((r) => r === false) && (await P.verifyPbkdf2(null, h).catch(() => "threw")) === false,
    `${res.filter((r) => r === false).length} of ${res.length} refused` + (res.some((r) => r !== false) ? `; not refused: ${res.map((r, i) => (r === false ? "" : i)).filter(String).join(",")}` : ""));
  /* a stored count above 2,000,000 is refused before any work: ten million
     rounds take seconds, the refusal well under half a second */
  const t0 = Date.now();
  const huge = await P.verifyPbkdf2("Tr0ub4dor&3", `pbkdf2$10000000$${salt}$${key}`).catch(() => "threw");
  const ms = Date.now() - t0;
  add("a huge stored count is refused without being run", huge === false && ms < 500, `${ms} ms`);
  return out;
}

/* ── C. index.ts with a stand-in Deno and supabase-js ─────────────────── */
async function indexChecks(handlerSrc, pbkdf2Src, indexSrc) {
  const out = [];
  const add = (label, ok, detail) => out.push({ label, ok, detail });
  const d = join(TMP, `i${++nLoad}`);
  mkdirSync(d);
  writeFileSync(join(d, "handler.js"), handlerSrc);
  writeFileSync(join(d, "pbkdf2.js"), pbkdf2Src);
  writeFileSync(join(d, "index.ts"), indexSrc);
  const fake = join(d, "fake-supabase.mjs");
  writeFileSync(fake, `
export const log = [];
export function reset() { log.length = 0; }
export function createClient(url, key) {
  const chain = (table) => {
    const b = new Proxy({}, { get(_, prop) {
      if (prop === "then") return (res) => res({ data: table === "auth_flows:one" ? null : [], error: null, count: 0 });
      return (...args) => { log.push([table, String(prop), args]); return b; };
    } });
    return b;
  };
  const auth = { admin: new Proxy({}, { get: (_, p) => async (...a) => { log.push(["auth.admin", String(p), a]); return { data: { user: { id: "u" }, properties: {} }, error: null }; } }) };
  return { url, key, from: (t) => { log.push(["from", t, key]); return chain(t); }, auth };
}`);
  const outfile = join(d, "fn.mjs");
  await build({ entryPoints: [join(d, "index.ts")], bundle: true, format: "esm", platform: "neutral", outfile, logLevel: "error",
    plugins: [{ name: "npm-stand-in", setup(b) { b.onResolve({ filter: /^npm:@supabase\/supabase-js/ }, () => ({ path: pathToFileURL(fake).href, external: true })); } }] });
  const F = await import(pathToFileURL(fake).href);
  const realFetch = globalThis.fetch;
  let boots = 0;
  const FULL = { SUPABASE_URL: "https://proj.test", SUPABASE_SECRET_KEYS: JSON.stringify({ default: "sb_secret_gate" }), SUPABASE_PUBLISHABLE_KEYS: JSON.stringify({ default: "sb_publishable_gate" }),
    EMAILJS_SERVICE_ID: "service_gate", EMAILJS_TEMPLATE_ID: "template_gate", EMAILJS_PUBLIC_KEY: "pub_gate", EMAILJS_PRIVATE_KEY: "priv_gate" };
  async function boot(env) {
    F.reset();
    const sent = [];
    globalThis.Deno = { env: { get: (k) => env[k] } };
    globalThis.fetch = async (url, init = {}) => { sent.push({ url: String(url), init }); return new Response("OK", { status: 200 }); };
    const mod = await import(pathToFileURL(outfile).href + `?boot=${++boots}`);
    const post = async (body) => {
      const r = await mod.default.fetch(new Request("https://proj.test/functions/v1/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }));
      return { status: r.status, j: await r.json().catch(() => null) };
    };
    return { post, sent };
  }
  try {
    const missing = [];
    for (const k of Object.keys(FULL)) {
      const env = { ...FULL }; delete env[k];
      const b = await boot(env);
      if ((await b.post({ action: "ping" })).status !== 503) missing.push(k);
    }
    const full = await boot(FULL);
    const up = await full.post({ action: "ping" });
    add("index.ts answers 503 when any one of its seven secrets is missing, and runs with all of them",
      missing.length === 0 && up.status === 200, missing.length ? `ran without: ${missing.join(", ")}` : "7 of 7 refused when absent; 200 with all");

    const m = await full.post({ action: "email", email: "probe@example.test" });
    const mail = full.sent.find((s) => s.url === "https://api.emailjs.com/api/v1.0/email/send");
    const body = mail ? JSON.parse(mail.init.body) : {};
    add("without AUTH_TEST_MODE even @example.test gets its code by mail, sent with the private key",
      m.status === 200 && !("testCode" in (m.j ?? {})) && body.service_id === "service_gate" && body.template_id === "template_gate" && body.user_id === "pub_gate"
        && body.accessToken === "priv_gate" && body.template_params?.to_email === "probe@example.test" && /^\d{6}$/.test(body.template_params?.otp_code ?? ""),
      mail ? `POST ${mail.url} ${Object.keys(body).join(",")}` : `no mail sent (${m.status})`);
    add("the code is six digits and the ticket a 43-character url-safe string",
      /^\d{6}$/.test(body.template_params?.otp_code ?? "") && /^[A-Za-z0-9_-]{43}$/.test(m.j?.ticket ?? ""), `ticket ${m.j?.ticket?.length} chars`);
    const tm = await boot({ ...FULL, AUTH_TEST_MODE: "example.test-only" });
    const a = await tm.post({ action: "email", email: "probe@example.test" });
    const b = await tm.post({ action: "email", email: "probe@mail.test" });
    const ish = await boot({ ...FULL, AUTH_TEST_MODE: "yes" });
    const c = await ish.post({ action: "email", email: "probe@example.test" });
    add("AUTH_TEST_MODE=example.test-only returns the code to @example.test only; any other value does nothing",
      /^\d{6}$/.test(a.j?.testCode ?? "") && !tm.sent.some((s) => s.init.body?.includes("probe@example.test")) && !("testCode" in (b.j ?? {}))
        && tm.sent.some((s) => s.init.body?.includes("probe@mail.test")) && !("testCode" in (c.j ?? {})),
      `example.test ${a.j?.testCode ? "code returned" : "no code"}; mail.test ${"testCode" in (b.j ?? {}) ? "code returned" : "mailed"}; mode "yes" ${"testCode" in (c.j ?? {}) ? "code returned" : "mailed"}`);
    const keys = F.log.filter((x) => x[0] === "from").map((x) => x[2]);
    add("the database is reached with the secret key, picked from SUPABASE_SECRET_KEYS",
      keys.length > 0 && keys.every((k) => k === "sb_secret_gate"), `${keys.length} table calls, keys ${[...new Set(keys)].join(",")}`);
  } catch (e) {
    add("index.ts runs under the stand-in", false, String(e?.message ?? e).slice(0, 160));
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.Deno;
  }
  return out;
}

/* ── run A-C on the real files ────────────────────────────────────────── */
const SRC = { handler: read(`${FN}/handler.js`), pbkdf2: read(`${FN}/pbkdf2.js`), index: read(`${FN}/index.ts`) };
const real = await load(SRC.handler, SRC.pbkdf2);
async function allChecks(src, mods) {
  return [...await runScenarios(mods.H, mods.P), ...await pbkdf2Checks(mods.P), ...await indexChecks(src.handler, src.pbkdf2, src.index)];
}
console.log("\nA-C. the function");
for (const r of await allChecks(SRC, real)) check(r.ok, r.label, r.detail);

/* ── D. the browser side: src/lib/auth-api.js ─────────────────────────── */
console.log("\nD. the browser side");
{
  const outfile = join(TMP, "auth-api.mjs");
  await build({ entryPoints: [join(ROOT, "src/lib/auth-api.js")], bundle: true, format: "esm", platform: "neutral", outfile, logLevel: "error",
    define: { "import.meta.env": JSON.stringify({ MODE: "test", VITE_SUPABASE_URL: "https://sb.test", VITE_SUPABASE_KEY: "pub" }) } });
  const store = new Map();
  globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
  const events = [];
  globalThis.window = { dispatchEvent: (e) => events.push(e.type) };
  const sent = [];
  let reply = () => new Response("{}", { status: 200 });
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => { sent.push({ url: String(url), init }); return reply(String(url), init); };
  try {
    const A = await import(pathToFileURL(outfile).href);
    const now = () => Math.floor(Date.now() / 1000);
    store.set("evtol_session", JSON.stringify({ id: "old", name: "Old", email: "old@mail.test", token: "abc123" }));
    const oldGone = A.getSession() === null && !store.has("evtol_session");
    const anonH = await A.restHeaders();
    check(oldGone && anonH.Authorization === "Bearer pub" && anonH.apikey === "pub",
      "a session saved before CHG-134 (no tokens) reads as signed out and is removed; signed out, calls carry the public key",
      `old session ${oldGone ? "removed" : "kept"}; ${anonH.Authorization}`);
    const s = A.buildSession({ id: "ada00001", email: "ada@mail.test", first_name: "Ada", last_name: "Byron", has_password: true, pw_hash: "x" },
      { access_token: "at-1", refresh_token: "rt-1", expires_at: now() + 3600 });
    A.saveSession(s);
    const h1 = await A.restHeaders({ Prefer: "return=minimal" });
    check(s.name === "Ada Byron" && s.hasPassword === true && !JSON.stringify(s).includes("pw_hash") && h1.Authorization === "Bearer at-1" && h1.apikey === "pub" && h1.Prefer === "return=minimal" && sent.length === 0,
      "signed in, calls carry the user's token (no request made for it), and the saved session keeps no password field",
      `${h1.Authorization}; ${Object.keys(s).join(",")}`);
    A.saveSession({ ...s, auth: { ...s.auth, expires_at: now() + 30 } });
    reply = (url) => (url.includes("grant_type=refresh_token") ? new Response(JSON.stringify({ access_token: "at-2", refresh_token: "rt-2", expires_in: 3600 }), { status: 200 }) : new Response("{}"));
    const [t1, t2] = await Promise.all([A.accessToken(), A.accessToken()]);
    const ren = sent.filter((x) => x.url === "https://sb.test/auth/v1/token?grant_type=refresh_token");
    const saved = JSON.parse(store.get("evtol_session"));
    check(t1 === "at-2" && t2 === "at-2" && ren.length === 1 && JSON.parse(ren[0].init.body).refresh_token === "rt-1" && saved.auth.refresh_token === "rt-2" && saved.auth.expires_at > now() + 3000,
      "under a minute from expiry the token is renewed once for two callers, and the new tokens are saved",
      `${ren.length} renewal(s); saved ${saved.auth.access_token}/${saved.auth.refresh_token}`);
    A.saveSession({ ...saved, auth: { ...saved.auth, expires_at: now() - 5 } });
    reply = () => new Response(JSON.stringify({ error: "invalid_grant" }), { status: 400 });
    const t3 = await A.accessToken();
    check(t3 === null && !store.has("evtol_session") && events.includes(A.SESSION_EVENT),
      "a renewal the server refuses signs this tab out and tells the page",
      `token ${t3}; session ${store.has("evtol_session") ? "kept" : "removed"}; events ${events.join(",")}`);
    sent.length = 0;
    reply = () => new Response(JSON.stringify({ ticket: "t".repeat(43), email: "ada@mail.test" }), { status: 200 });
    const c1 = await A.authCall("login", { identifier: "ada", password: "pw", action: "finish" });
    const req = sent[0], rb = JSON.parse(req.init.body);
    reply = () => new Response(JSON.stringify({ error: { code: "bad_password", message: "Wrong password." } }), { status: 401 });
    const c2 = await A.authCall("login", {});
    reply = () => { throw new TypeError("network"); };
    const c3 = await A.authCall("ping");
    reply = () => new Response("<html>", { status: 502 });
    const c4 = await A.authCall("ping");
    check(c1.ok && req.url === "https://sb.test/functions/v1/auth" && req.init.method === "POST" && rb.action === "login" && req.init.headers.apikey === "pub"
        && !c2.ok && c2.error.code === "bad_password" && !c3.ok && c3.error.code === "offline" && !c4.ok && c4.error.code === "server",
      "authCall posts the action (which the body cannot override) to /functions/v1/auth, and turns refusals, no network and junk into errors",
      `${req.url} action ${rb.action}; ${c2.error?.code}, ${c3.error?.code}, ${c4.error?.code}`);
  } catch (e) {
    check(false, "src/lib/auth-api.js runs under Node", String(e?.stack ?? e).slice(0, 200));
  } finally {
    globalThis.fetch = realFetch;
    delete globalThis.localStorage;
    delete globalThis.window;
  }
}

/* ── E. src/: nothing of sign-in left in the page ─────────────────────── */
console.log("\nE. the site's source");
{
  const walk = (d) => readdirSync(join(ROOT, d)).flatMap((f) => {
    const p = `${d}/${f}`;
    return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p];
  });
  const files = walk("src").filter((p) => /\.(js|jsx|mjs|ts|tsx)$/.test(p));
  const code = (p) => read(p).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
  const hits = (re) => files.filter((p) => re.test(code(p)));
  const banned = [["api.emailjs.com", /api\.emailjs\.com/], ["pw_hash", /pw_hash|pwHash/], ["a code made in the page", /generateOTP|verifyOTP|sendOTPEmail/],
    ["the guest owner token", /evtol_owner_token|owner_token/], ["a password hashed in the page", /hashPassword|verifyPassword|lib\/password/],
    ["the old auth mode", /supabaseAuth|AUTH_MODE|SBAuth/], ["an SSO code", /SSO_CODE/]];
  const found = banned.map(([n, re]) => [n, hits(re)]).filter(([, f]) => f.length);
  check(found.length === 0,
    "no file in src/ mails a code, makes or checks one, handles a password hash, or keeps the guest owner token, the old auth mode or an SSO code",
    found.length ? found.map(([n, f]) => `${n}: ${f.join(", ")}`).join("; ") : `${files.length} files, ${banned.length} patterns, none found`);
  const rest = files.filter((p) => /\/rest\/v1\//.test(code(p)));
  const noToken = rest.filter((p) => !/restHeaders\(/.test(code(p)));
  const publicBearer = files.filter((p) => p !== "src/lib/auth-api.js" && p !== "src/lib/ai-client.js" && /Bearer \$\{(SB_KEY|SUPABASE_KEY|BRAND_SB_KEY|key)\}|"Bearer " ?\+ ?[A-Z_]*KEY/.test(code(p)));
  check(rest.length >= 5 && noToken.length === 0 && publicBearer.length === 0,
    "every file that calls the database sends restHeaders() (the user's token), and none sends the public key as the user",
    `${rest.length} files call /rest/v1/` + (noToken.length ? `; without restHeaders: ${noToken.join(", ")}` : "") + (publicBearer.length ? `; public key as Bearer: ${publicBearer.join(", ")}` : ""));
  const usersCalls = files.flatMap((p) => [...code(p).matchAll(/evtol_users\?[^"'`]*/g)].map((m) => `${p}: ${m[0]}`));
  check(usersCalls.length >= 1 && usersCalls.every((c) => /select=\$\{PROFILE_COLUMNS\}|^.*id=eq\./.test(c)) && !usersCalls.some((c) => /select=\*/.test(c)),
    "the page reads evtol_users only by the profile column list, never select=*",
    usersCalls.join("; "));
  const auth = code("src/AuthSystem.jsx");
  const used = [...new Set([...auth.matchAll(/(?:authCall|startStep)\("([a-z-]+)"/g)].map((m) => m[1]))].sort();
  const serverActions = [...SRC.handler.matchAll(/^ {4}async "?([a-z-]+)"?\(/gm)].map((m) => m[1]);
  const unknown = used.filter((a) => !serverActions.includes(a));
  check(used.join() === ["change-password", "email", "finish", "login", "ping", "register", "resend", "reset", "set-password"].join() && unknown.length === 0,
    "the sign-in window uses all nine server actions, and no action the server lacks",
    `page: ${used.join(", ")}; server: ${serverActions.join(", ")}`);
}

/* ── the mutants: each breaks one rule; each must be caught ───────────── */
console.log("\nMutants");
const MUTANTS = [
  ["handler", "the password not checked", "if (!(await accountPasswordOk(profile, b.password))) refuse(401", "if (false) refuse(401"],
  ["handler", "a wrong code accepted", "if (!sameString(await codeHash(ticket, clean), row.code_hash))", "if (false)"],
  ["handler", "wrong codes not limited", "if (n > LIMITS.maxAttempts) refuse", "if (false) refuse"],
  ["handler", "the code never expires", "if (now() > Date.parse(row.code_sent_at) + LIMITS.codeTtlMs)", "if (false)"],
  ["handler", "the step never expires", "if (!row || row.used_at || now() > Date.parse(row.expires_at))", "if (!row || row.used_at)"],
  ["handler", "a used step accepted again", "if (!(await store.consume(row.id))) refuse", "if (false) refuse"],
  ["handler", "a reset code signs in", "if (row.purpose === \"reset\") {\n        await store.update(row.id, { verified_at: iso(now()) });\n        return { verified: true };\n      }", ""],
  ["handler", "a password set without the confirmed code", "if (row.purpose !== \"reset\" || !row.verified_at ||", "if (row.purpose !== \"reset\" ||"],
  ["handler", "the confirmed reset never runs out", "now() > Date.parse(row.verified_at) + LIMITS.verifiedTtlMs)", "false)"],
  ["handler", "the code answered to everyone", "if (exposeCodeFor(email)) return { ...out, testCode: code };", "return { ...out, testCode: code };"],
  ["handler", "the password hash shown to the browser", "for (const k of PROFILE_COLUMNS) out[k] = p?.[k] ?? null;", "for (const k of [...PROFILE_COLUMNS, \"pw_hash\"]) out[k] = p?.[k] ?? null;"],
  ["handler", "an old hash moved without being checked", "if (!(await legacyVerify(password, stored))) return false;", ""],
  ["handler", "no hourly limit per email", "if ((await store.countSince(email, iso(t - 3_600_000))) >= LIMITS.flowsPerEmailHour)", "if (false)"],
  ["handler", "resend without the wait", "if (wait > 0) refuse", "if (false) refuse"],
  ["handler", "a password-less account signed in with any password", "refuse(409, \"code_only\"", "return true; refuse(409, \"code_only\""],
  ["handler", "register without a password", "if (row.purpose === \"register\") checkPassword(b.password);", ""],
  ["handler", "the ticket stored as it is", "ticket_hash: await ticketHash(ticket), purpose", "ticket_hash: ticket, purpose"],
  ["handler", "change-password without the token", "if (!user?.id) refuse(401, \"signed_out\"", "if (false) refuse(401, \"signed_out\""],
  ["handler", "mail failure taken for sent", "try { await mail.sendCode(email, code); }\n    catch { refuse(502", "try { await mail.sendCode(email, code); }\n    catch { return out; refuse(502"],
  ["handler", "a crash's message passed to the browser", "return json(500, { error: { code: \"server\", message: \"Sign-in failed on the server. Try again.\" } });", "return json(500, { error: { code: \"server\", message: String(e.message) } });"],
  ["handler", "an action from the prototype", "Object.hasOwn(actions, body.action)", "body.action in actions"],
  ["pbkdf2", "any pbkdf2 key accepted", "return d === 0;", "return true;"],
  ["pbkdf2", "the base64 form accepted", "if (parts.length !== 4 || parts[0] !== \"pbkdf2\") return false;", "if (parts.length !== 4 || parts[0] !== \"pbkdf2\") return atob(stored) === password;"],
  ["pbkdf2", "any count run", "iterations > MAX_ITERATIONS) return false;", "false) return false;"],
  ["index", "the test hook without AUTH_TEST_MODE", "exposeCodeFor: (email: string) => TEST_MODE && email.endsWith(\"@example.test\"),", "exposeCodeFor: (email: string) => email.endsWith(\"@example.test\"),"],
  ["index", "the test hook for every address", "exposeCodeFor: (email: string) => TEST_MODE && email.endsWith(\"@example.test\"),", "exposeCodeFor: (email: string) => TEST_MODE,"],
  ["index", "running without the mail keys", "MAIL.service && MAIL.template && MAIL.pub && MAIL.priv", "MAIL.service"],
  ["index", "EmailJS without the private key", "user_id: MAIL.pub, accessToken: MAIL.priv,", "user_id: MAIL.pub,"],
  ["index", "the test mode switched on by any value", "env(\"AUTH_TEST_MODE\") === \"example.test-only\"", "!!env(\"AUTH_TEST_MODE\")"],
];
let killed = 0;
for (const [file, label, from, to] of MUTANTS) {
  const src = { ...SRC };
  if (src[file].split(from).length !== 2) { check(false, `mutant applies: ${label}`, `"${from.slice(0, 60)}" is not in ${file} exactly once`); continue; }
  src[file] = src[file].replace(from, to);
  let caught = [];
  try {
    const mods = await load(src.handler, src.pbkdf2);
    const res = file === "index" ? await indexChecks(src.handler, src.pbkdf2, src.index) : file === "pbkdf2"
      ? [...await pbkdf2Checks(mods.P), ...await runScenarios(mods.H, mods.P)] : await runScenarios(mods.H, mods.P);
    caught = res.filter((r) => !r.ok).map((r) => r.label);
  } catch (e) { caught = [`load failed: ${String(e?.message ?? e).slice(0, 80)}`]; }
  if (caught.length) killed++;
  check(caught.length > 0, `mutant caught: ${label}`, caught.length ? `by: ${caught[0].slice(0, 90)}${caught.length > 1 ? ` (+${caught.length - 1})` : ""}` : "NO CHECK FAILED");
}

rmSync(TMP, { recursive: true, force: true });
console.log("=".repeat(78));
console.log(`${passes} passed, ${fails.length} failed (${killed} of ${MUTANTS.length} mutants caught)`);
if (fails.length) console.log("FAILED:\n  " + fails.join("\n  "));
console.log(fails.length ? "SIGN-IN SERVER GATE FAILED" : "SIGN-IN SERVER GATE PASSED");
process.exit(fails.length ? 1 : 0);
