/* =====================================================================
   THE AI KEY STAYS ON THE SERVER
   =====================================================================
   Until CHG-131 the site called Groq from the browser with VITE_GROQ_KEY,
   a value Vite writes into the public bundle, so anyone could copy the key
   from the live site. The calls now go to the Supabase Edge Function
   ai-chat (supabase/functions/ai-chat), which holds the key as the server
   secret GROQ_API_KEY and forwards only what policy.js allows.

   Held here:
   A. policy.js offers exactly the two models src/lib/ai-model.js names;
      accepts the site's request shapes; refuses malformed, oversized or
      off-list requests with the right status; caps the completion tokens
      at 2,000; and forwards only model, messages (role and content) and
      max_completion_tokens.
   B. handler.js answers the CORS preflight, refuses other methods,
      refuses everything when the key is not set, never calls Groq for a
      refused request, returns Groq's answer in Groq's shape, reports which
      models the key can reach when a model is gone, passes Groq's errors
      on, limits one address per minute (keyed by a salted hash, never the
      address), and puts CORS headers on every answer.
   C. index.ts, bundled and run under Node with a stand-in Deno and fetch,
      sends the shaped request to Groq's chat endpoint with the server key,
      reads exactly the three secrets it documents, and applies
      AI_PER_MINUTE.
   D. src/lib/ai-client.js posts to <supabase>/functions/v1/ai-chat with
      the public Supabase key, and returns a 503 without any request when
      the build has no Supabase project.
   E. describeModelError reads the function's {error:{message, available}}
      and makes no request of its own.
   F. No source file names Groq's API host or a VITE_GROQ setting; every
      AI call in src/ goes through aiFetch with one of the two models, at
      most 2,000 tokens and at most 12 messages; the set-up page exists.
   ===================================================================== */
import { readFileSync, readdirSync, statSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname, relative } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r/g, "");
const FN = "supabase/functions/ai-chat";
const fails = [];
let passes = 0;
const check = (ok, label, detail = "") => {
  if (ok) passes++; else fails.push(label);
  console.log(`  ${ok ? "PASS" : "FAIL"}  ${label}${detail ? `\n          ${detail}` : ""}`);
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
console.log("AI PROXY GATE");
console.log("=".repeat(78));

const policy = await import(pathToFileURL(join(ROOT, FN, "policy.js")).href);
const handlerMod = await import(pathToFileURL(join(ROOT, FN, "handler.js")).href);
const model = await import(pathToFileURL(join(ROOT, "src/lib/ai-model.js")).href);
const client = await import(pathToFileURL(join(ROOT, "src/lib/ai-client.js")).href);
const { shapeRequest, AI_MODELS, LIMITS } = policy;
const { makeHandler, makeLimiter, clientIp, hashIp, CORS_HEADERS } = handlerMod;
const FAST = model.GROQ_MODEL_FAST, LARGE = model.GROQ_MODEL_LARGE;

/* A ── policy ─────────────────────────────────────────────────────────── */
check(same([...AI_MODELS].sort(), [FAST, LARGE].sort()),
  "the function offers exactly the two models src/lib/ai-model.js names",
  `function: ${AI_MODELS.join(", ")}; site: ${FAST}, ${LARGE}`);

const msg = (role, n = 20) => ({ role, content: "x".repeat(n) });
const hist = Array.from({ length: 10 }, (_, i) => msg(i % 2 ? "assistant" : "user"));
const siteShapes = [
  { model: FAST, max_tokens: 250, messages: [msg("system"), msg("user")] },
  { model: FAST, max_tokens: 800, messages: [msg("system"), ...hist] },
  { model: FAST, max_tokens: 2000, messages: [msg("user", 9000)] },
  { model: LARGE, max_tokens: 1800, messages: [msg("user", 4000)] },
];
const shaped = siteShapes.map(shapeRequest);
check(shaped.every((s, i) => s.ok && s.groq.max_completion_tokens === siteShapes[i].max_tokens
    && s.groq.messages.length === siteShapes[i].messages.length),
  "the site's four request shapes pass unchanged (250, 800, 2,000, 1,800 tokens)",
  shaped.map((s) => (s.ok ? s.groq.max_completion_tokens : `refused ${s.status}`)).join(", "));

const refusals = [
  ["not an object", null, 400], ["an array", [], 400],
  ["an unknown model", { model: "llama-3.1-8b-instant", messages: [msg("user")] }, 400],
  ["max_tokens 0", { model: FAST, max_tokens: 0, messages: [msg("user")] }, 400],
  ["max_tokens 1.5", { model: FAST, max_tokens: 1.5, messages: [msg("user")] }, 400],
  ["max_tokens as text", { model: FAST, max_tokens: "800", messages: [msg("user")] }, 400],
  ["no messages", { model: FAST, messages: [] }, 400],
  ["13 messages", { model: FAST, messages: Array.from({ length: 13 }, () => msg("user")) }, 400],
  ["role tool", { model: FAST, messages: [msg("tool")] }, 400],
  ["content not text", { model: FAST, messages: [{ role: "user", content: [{ type: "text" }] }] }, 400],
  ["a 30,001-character message", { model: FAST, messages: [msg("user", 30001)] }, 413],
  ["60,003 characters in all", { model: FAST, messages: [msg("user", 20001), msg("user", 20001), msg("user", 20001)] }, 413],
];
const got = refusals.map(([, b]) => shapeRequest(b));
check(got.every((r, i) => !r.ok && r.status === refusals[i][2] && typeof r.error === "string" && r.error.length > 10),
  `${refusals.length} malformed or oversized requests are refused with 400 or 413 and a reason`,
  refusals.map(([n], i) => `${n}: ${got[i].ok ? "PASSED" : got[i].status}`).join("; "));

const a = shapeRequest({ model: FAST, max_tokens: 5000, messages: [msg("user")] });
const b = shapeRequest({ model: FAST, messages: [msg("user")] });
const c = shapeRequest({ model: FAST, max_tokens: 100, max_completion_tokens: 300, messages: [msg("user")] });
check(a.ok && a.groq.max_completion_tokens === LIMITS.maxCompletionTokens && LIMITS.maxCompletionTokens === 2000
    && b.ok && b.groq.max_completion_tokens === 800 && c.ok && c.groq.max_completion_tokens === 300,
  "tokens: 5,000 asked is capped at 2,000; none asked gives 800; max_completion_tokens wins over max_tokens",
  `${a.groq?.max_completion_tokens}, ${b.groq?.max_completion_tokens}, ${c.groq?.max_completion_tokens}`);

const extra = shapeRequest({ model: FAST, max_tokens: 50, stream: true, tools: [{}], temperature: 2, n: 5, user: "u",
  messages: [{ role: "user", content: "hi", mode: "chat", name: "n", tool_calls: [] }] });
check(extra.ok && same(Object.keys(extra.groq).sort(), ["max_completion_tokens", "messages", "model"])
    && same(Object.keys(extra.groq.messages[0]).sort(), ["content", "role"]) && !("max_tokens" in extra.groq),
  "only model, messages (role, content) and max_completion_tokens reach Groq; stream, tools and the rest are dropped",
  `forwarded: ${extra.ok ? Object.keys(extra.groq).join(", ") : "refused"}`);

/* B ── handler ────────────────────────────────────────────────────────── */
const groqOk = { status: 200, json: { choices: [{ message: { role: "assistant", content: "answer" } }], usage: { total_tokens: 9 } } };
function rig({ key = "k", groq = groqOk, models = ["m1", "m2"], perMinute = 100, now } = {}) {
  const calls = [], keys = [];
  const lim = makeLimiter({ perMinute, now });
  const h = makeHandler({
    groqKey: key,
    callGroq: async (body) => { calls.push(body); if (groq instanceof Error) throw groq; return groq; },
    listModels: async () => { if (models instanceof Error) throw models; return models; },
    limiter: (k) => { keys.push(k); return lim(k); },
    hash: (ip) => hashIp(ip, "salt"),
  });
  return { h, calls, keys };
}
const post = (body, ip = "203.0.113.7") => new Request("https://fn.test/ai-chat", {
  method: "POST", headers: { "content-type": "application/json", ...(ip ? { "x-forwarded-for": ip } : {}) },
  body: typeof body === "string" ? body : JSON.stringify(body) });
const good = { model: FAST, max_tokens: 250, messages: [msg("system"), msg("user")] };
const all = [];
const keep = (r) => { all.push(r); return r; };

{
  const { h, calls } = rig();
  const pre = keep(await h(new Request("https://fn.test/ai-chat", { method: "OPTIONS" })));
  const get = keep(await h(new Request("https://fn.test/ai-chat", { method: "GET" })));
  check(pre.status === 200 && pre.headers.get("access-control-allow-methods") === "POST, OPTIONS"
      && /apikey/.test(pre.headers.get("access-control-allow-headers") || "") && get.status === 405 && calls.length === 0,
    "OPTIONS answers the preflight (methods, apikey header allowed); GET is refused with 405",
    `OPTIONS ${pre.status}, GET ${get.status}`);
}
{
  const { h, calls } = rig({ key: "" });
  const r = keep(await h(post(good)));
  const j = await r.json();
  check(r.status === 503 && /GROQ_API_KEY/.test(j.error?.message) && calls.length === 0,
    "with no GROQ_API_KEY secret every request gets 503 naming the secret, and Groq is not called",
    `${r.status}: ${j.error?.message}`);
}
{
  const { h, calls } = rig();
  const r1 = keep(await h(post("{not json")));
  const r2 = keep(await h(post("x".repeat(LIMITS.maxBodyChars + 1))));
  const r3 = keep(await h(post({ ...good, model: "other/model" })));
  const r4 = keep(await h(post({ ...good, messages: [msg("user", 30001)] })));
  check(r1.status === 400 && r2.status === 413 && r3.status === 400 && r4.status === 413 && calls.length === 0,
    "bad JSON (400), a body over 200,000 characters (413) and policy refusals (400, 413) never reach Groq",
    `${r1.status}, ${r2.status}, ${r3.status}, ${r4.status}; Groq calls: ${calls.length}`);
}
{
  const { h, calls } = rig();
  const r = keep(await h(post(good)));
  const j = await r.json();
  check(r.status === 200 && calls.length === 1 && same(calls[0], shapeRequest(good).groq)
      && j.choices?.[0]?.message?.content === "answer" && j.model === FAST,
    "a good request reaches Groq exactly as policy.js shaped it, and the answer comes back in Groq's shape",
    `sent ${JSON.stringify(Object.keys(calls[0] || {}))}; got "${j.choices?.[0]?.message?.content}"`);
}
{
  const gone = { status: 404, json: { error: { message: "The model `x` does not exist or you do not have access to it." } } };
  const r1 = keep(await rig({ groq: gone, models: ["openai/gpt-oss-20b", "z"] }).h(post(good)));
  const j1 = await r1.json();
  const r2 = keep(await rig({ groq: gone, models: new Error("down") }).h(post(good)));
  const j2 = await r2.json();
  check(r1.status === 404 && same(j1.error?.available, ["openai/gpt-oss-20b", "z"]) && /does not exist/.test(j1.error?.message)
      && r2.status === 404 && j2.error?.available === null,
    "a model Groq no longer serves gives 404 with the models the key can reach (null if that list fails)",
    `available: ${JSON.stringify(j1.error?.available)}, then ${JSON.stringify(j2.error?.available)}`);
}
{
  const r1 = keep(await rig({ groq: { status: 429, json: { error: { message: "Rate limit reached for model" } } } }).h(post(good)));
  const j1 = await r1.json();
  const r2 = keep(await rig({ groq: { status: 302, text: "moved" } }).h(post(good)));
  const r3 = keep(await rig({ groq: new Error("ECONNRESET") }).h(post(good)));
  check(r1.status === 429 && /Rate limit/.test(j1.error?.message) && r2.status === 502 && r3.status === 502,
    "Groq's errors pass on with their status (429); a non-error odd status or no connection gives 502",
    `${r1.status}, ${r2.status}, ${r3.status}`);
}
{
  let t = 0;
  const { h, calls, keys } = rig({ perMinute: 3, now: () => t });
  const s = [];
  for (let i = 0; i < 4; i++) s.push((keep(await h(post(good, "198.51.100.9")))).status);
  const other = keep(await h(post(good, "198.51.100.10"))).status;
  const noIp = keep(await h(post(good, null))).status;
  t = 60000;
  const later = keep(await h(post(good, "198.51.100.9"))).status;
  check(same(s, [200, 200, 200, 429]) && other === 200 && noIp === 200 && later === 200 && calls.length === 6
      && keys.every((k) => /^[0-9a-f]{16}$/.test(k) && !k.includes("198")),
    "one address: 3 a minute pass and the 4th gets 429; another address, no address, and the next minute pass; the limiter sees only a hash",
    `${s.join(", ")}; other ${other}; none ${noIp}; next minute ${later}; keys like ${keys[0]}`);
}
{
  const H = (v) => new Headers(v === undefined ? {} : { "x-forwarded-for": v });
  const ips = [clientIp(H("192.0.2.1, 10.0.0.1")), clientIp(H(" 2001:db8::1 ")), clientIp(H("<script>")), clientIp(H(undefined))];
  const h1 = await hashIp("192.0.2.1", "s1"), h2 = await hashIp("192.0.2.1", "s1");
  const h3 = await hashIp("192.0.2.1", "s2"), h4 = await hashIp("192.0.2.2", "s1");
  check(same(ips, ["192.0.2.1", "2001:db8::1", null, null]) && h1 === h2 && h1 !== h3 && h1 !== h4 && /^[0-9a-f]{16}$/.test(h1),
    "the address is the first X-Forwarded-For entry (junk ignored); its hash is stable, salted and 16 hex digits",
    `${JSON.stringify(ips)}; ${h1}`);
}
check(all.length >= 20 && all.every((r) => r.headers.get("access-control-allow-origin") === CORS_HEADERS["Access-Control-Allow-Origin"]),
  "every answer the handler gave above carries the CORS headers, so the browser can read errors too",
  `${all.length} answers`);

/* C ── index.ts under a stand-in Deno ─────────────────────────────────── */
const TMP = mkdtempSync(join(ROOT, "node_modules", ".aiproxy-"));
const realFetch = globalThis.fetch;
try {
  const outfile = join(TMP, "fn.mjs");
  await build({ entryPoints: [join(ROOT, FN, "index.ts")], bundle: true, format: "esm", platform: "neutral",
    outfile, logLevel: "error" });
  let n = 0;
  async function boot(env, groqReply) {
    const read = [], sent = [];
    globalThis.Deno = { env: { get: (k) => { read.push(k); return env[k]; } } };
    globalThis.fetch = async (url, init = {}) => {
      sent.push({ url: String(url), init });
      if (String(url).endsWith("/models"))
        return new Response(JSON.stringify({ data: [{ id: "b-model" }, { id: "a-model" }] }), { status: 200 });
      return new Response(JSON.stringify(groqReply.json), { status: groqReply.status });
    };
    const mod = await import(pathToFileURL(outfile).href + `?boot=${++n}`);
    return { fn: mod.default.fetch, read, sent };
  }
  const k = "gsk_test_not_a_real_key";
  const A = await boot({ GROQ_API_KEY: k }, groqOk);
  const r = await A.fn(post({ ...good, max_tokens: 9999 }));
  const j = await r.json();
  const s0 = A.sent[0] || { init: {} };
  const body = JSON.parse(s0.init.body || "{}");
  check(r.status === 200 && j.choices?.[0]?.message?.content === "answer" && A.sent.length === 1
      && s0.url === "https://api.groq.com/openai/v1/chat/completions" && s0.init.method === "POST"
      && new Headers(s0.init.headers).get("authorization") === `Bearer ${k}`
      && body.max_completion_tokens === 2000 && !("max_tokens" in body) && body.model === FAST,
    "index.ts posts the shaped request to Groq's chat endpoint with the server key (tokens capped at 2,000)",
    `${s0.url}; ${JSON.stringify(Object.keys(body))}`);
  check(same([...new Set(A.read)].sort(), ["AI_IP_SALT", "AI_PER_MINUTE", "GROQ_API_KEY"]) && !A.read.some((x) => /^SUPABASE_/.test(x)),
    "index.ts reads exactly the secrets it documents: GROQ_API_KEY, AI_PER_MINUTE, AI_IP_SALT",
    [...new Set(A.read)].join(", "));

  const B = await boot({ GROQ_API_KEY: k }, { status: 404, json: { error: { message: "does not exist" } } });
  const rb = await B.fn(post(good));
  const jb = await rb.json();
  const m = B.sent.find((x) => x.url.endsWith("/models"));
  check(rb.status === 404 && same(jb.error?.available, ["a-model", "b-model"]) && m
      && m.url === "https://api.groq.com/openai/v1/models" && new Headers(m.init.headers).get("authorization") === `Bearer ${k}`,
    "on a 404, index.ts lists the key's models at Groq's /models with the same key, sorted",
    JSON.stringify(jb.error?.available));

  const C = await boot({ GROQ_API_KEY: k, AI_PER_MINUTE: "2" }, groqOk);
  const cs = [];
  for (let i = 0; i < 3; i++) cs.push((await C.fn(post(good, "192.0.2.55"))).status);
  const D = await boot({}, groqOk);
  const rd = await D.fn(post(good));
  check(same(cs, [200, 200, 429]) && rd.status === 503 && D.sent.length === 0,
    "AI_PER_MINUTE=2 lets two requests a minute through from one address; with no GROQ_API_KEY nothing is sent",
    `${cs.join(", ")}; no key: ${rd.status}`);
} finally {
  globalThis.fetch = realFetch;
  delete globalThis.Deno;
  rmSync(TMP, { recursive: true, force: true });
}

/* D ── the browser side ───────────────────────────────────────────────── */
{
  const sent = [];
  globalThis.fetch = async (url, init) => { sent.push({ url, init }); return new Response("{}", { status: 200 }); };
  try {
    const off = await client.aiFetch(good, { url: undefined, key: undefined });
    const offJ = await off.json();
    const nSent = sent.length;
    const on = await client.aiFetch({ ...good, stream: true }, { url: "https://abc.supabase.co/", key: "pub-key" });
    const s = sent[0] || { init: { headers: {} } };
    check(off.status === 503 && /no Supabase project/.test(offJ.error?.message) && nSent === 0
        && !client.aiConfigured(undefined, "k") && !client.aiConfigured("u", "") && client.aiConfigured("u", "k"),
      "with no Supabase project the client answers 503 itself and sends nothing",
      `${off.status}: ${offJ.error?.message}`);
    check(on.status === 200 && sent.length === 1 && s.url === "https://abc.supabase.co/functions/v1/ai-chat"
        && s.init.method === "POST" && s.init.headers.apikey === "pub-key" && s.init.headers.Authorization === "Bearer pub-key"
        && same(Object.keys(JSON.parse(s.init.body)).sort(), ["max_tokens", "messages", "model"]),
      "the client posts model, max_tokens and messages to <supabase>/functions/v1/ai-chat with the public key",
      `${s.url}`);
  } finally { globalThis.fetch = realFetch; }
}

/* E ── describeModelError ─────────────────────────────────────────────── */
{
  let fetched = 0;
  globalThis.fetch = async () => { fetched++; throw new Error("no requests here"); };
  try {
    const e1 = await model.describeModelError(404, JSON.stringify({ error: { message: "does not exist", available: ["m-a", "m-b"] } }));
    const e2 = await model.describeModelError(404, JSON.stringify({ error: { message: "does not exist", available: null } }));
    const e3 = await model.describeModelError(500, JSON.stringify({ error: { message: "boom" } }));
    const e4 = await model.describeModelError(502, "plain text");
    check(/m-a, m-b/.test(e1) && /policy\.js/.test(e1) && /could not list/.test(e2) && /returned 500\. boom/.test(e3)
        && /returned 502\. plain text/.test(e4) && fetched === 0,
      "describeModelError reads the function's reply (models it can reach, or none) and makes no request",
      `"${e1.slice(0, 70)}..."`);
  } finally { globalThis.fetch = realFetch; }
}

/* F ── source ─────────────────────────────────────────────────────────── */
const walk = (d) => readdirSync(join(ROOT, d)).flatMap((f) => {
  const p = join(d, f);
  return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p.replace(/\\/g, "/")];
});
const srcFiles = walk("src").filter((p) => /\.(js|jsx|mjs|ts|tsx)$/.test(p));
const groqHost = srcFiles.filter((p) => read(p).includes("api.groq.com"));
const scanned = [...srcFiles, ...walk(".github").filter((p) => /\.ya?ml$/.test(p)), ".env.example", "README.md",
  ...walk("validation").filter((p) => p.endsWith(".mjs") && !p.endsWith("ai-proxy.mjs"))];
const viteGroq = scanned.filter((p) => /VITE_GROQ/.test(read(p)));
const tableRow = /^\| `VITE_GROQ_KEY`/m.test(read("DEPLOY.md"));
check(groqHost.length === 0 && viteGroq.length === 0 && !tableRow,
  "no file in src/ names Groq's API host, and no source, workflow, gate or settings file has a VITE_GROQ setting",
  `${scanned.length} files scanned` + (groqHost.length ? `; Groq host in: ${groqHost.join(", ")}` : "")
  + (viteGroq.length ? `; VITE_GROQ in: ${viteGroq.join(", ")}` : "") + (tableRow ? "; DEPLOY.md still lists it" : ""));

const calls = [];
for (const p of srcFiles.filter((f) => f !== "src/lib/ai-client.js")) {
  const t = read(p);
  for (const m of t.matchAll(/aiFetch\(\{([\s\S]*?)\}\);/g)) calls.push({ p, body: m[1], imports: /from "[./]*\/?(lib\/)?ai-client\.js"/.test(t) });
}
const bad = calls.filter(({ body, imports }) => {
  const mdl = /model:\s*(GROQ_MODEL_FAST|GROQ_MODEL_LARGE)\b/.test(body);
  const tok = +((body.match(/max_tokens:\s*(\d+)/) || [])[1] || NaN);
  const keepN = +((body.match(/\.slice\(-(\d+)\)/) || [])[1] || 0);
  const literal = (body.match(/\{\s*role:/g) || []).length;
  return !imports || !mdl || !(tok >= 1 && tok <= LIMITS.maxCompletionTokens) || keepN + literal > LIMITS.maxMessages;
});
check(calls.length === 4 && bad.length === 0,
  "the site's 4 AI calls all go through aiFetch with a listed model, at most 2,000 tokens and at most 12 messages",
  calls.map(({ p, body }) => `${relative("src", p).replace(/\\/g, "/")} ${(body.match(/max_tokens:\s*(\d+)/) || [])[1]}`).join("; ")
  + (bad.length ? `; WRONG: ${bad.map((x) => x.p).join(", ")}` : ""));

const doc = existsSync(join(ROOT, "docs/AI-PROXY.md")) ? read("docs/AI-PROXY.md") : "";
check(/supabase secrets set GROQ_API_KEY=/.test(doc) && /supabase functions deploy ai-chat/.test(doc) && /[Rr]evoke/.test(doc),
  "docs/AI-PROXY.md gives the secret, deploy and revoke steps",
  doc ? `${doc.split("\n").length} lines` : "missing");

console.log("=".repeat(78));
console.log(`${passes} passed, ${fails.length} failed`);
if (fails.length) console.log("FAILED:\n  " + fails.join("\n  "));
process.exit(fails.length ? 1 : 0);
