/* =====================================================================
   THE DATABASE RULES: WHO MAY READ AND WRITE WHICH ROWS
   =====================================================================
   Before CHG-134 every table of the site's Supabase database let anyone
   holding the public key read, add, change and delete every row, the
   account table's password hashes included. CHG-134 ships the rules that
   close it, in three files under supabase/:

     auth-schema.sql    additive and re-runnable: the sign-in tables and
                        the functions the rules call
     rls-policies.sql   the rules themselves, in one transaction
     rls-rollback.sql   the rules as they were, for going back

   There is no database in this gate. It reads the three files, splits them
   into statements and checks each rule's text: which table, which command,
   which roles and which row condition. It also checks the rules against
   the site's own code: every table the code calls is covered, and the
   account columns the code asks for are the columns it is allowed.
   The rules' behaviour on a real database is tried separately, on the
   staging project, in a transaction that is rolled back (docs/AUTH.md).
   Each entry of MUTANTS breaks one rule; every one must fail a check.
   ===================================================================== */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8").replace(/\r\n/g, "\n");

const TABLES = ["community_gallery", "evtol_ai_chat", "evtol_collab_members", "evtol_collab_requests", "evtol_collab_sessions",
  "evtol_designs", "evtol_leaderboard", "evtol_notifs", "evtol_public_designs", "evtol_reports", "evtol_user_branding",
  "evtol_users", "evtol_webrtc_signals"];
const OWN = { evtol_designs: "designs_own", evtol_reports: "reports_own", evtol_notifs: "notifs_own",
  evtol_user_branding: "branding_own", evtol_ai_chat: "ai_chat_own" };
const COLLAB = ["evtol_collab_sessions", "evtol_collab_requests", "evtol_collab_members", "evtol_webrtc_signals"];
const SHOWN = ["id", "email", "first_name", "last_name", "username", "mobile", "org", "provider", "avatar", "created_at"];
const EDITABLE = ["first_name", "last_name", "username", "mobile", "org", "avatar"];
const ME = "(select public.app_uid())";
/* the 23 rules the live database had before CHG-134 (read from its catalog 2026-12-30) */
const OLD_RULES = [
  "community_gallery|public delete|DELETE", "community_gallery|public insert|INSERT", "community_gallery|public read|SELECT",
  "community_gallery|public update|UPDATE", "evtol_collab_members|public_all|ALL", "evtol_collab_requests|public_all|ALL",
  "evtol_collab_sessions|Anyone can create a session|INSERT", "evtol_collab_sessions|Host can update session state|UPDATE",
  "evtol_collab_sessions|Sessions are readable by everyone|SELECT", "evtol_collab_sessions|public_all|ALL", "evtol_designs|public_all|ALL",
  "evtol_leaderboard|Anyone can submit to leaderboard|INSERT", "evtol_leaderboard|Leaderboard is public|SELECT", "evtol_leaderboard|public_all|ALL",
  "evtol_notifs|public_all|ALL", "evtol_public_designs|Anyone can publish a design|INSERT", "evtol_public_designs|Anyone can update view count|UPDATE",
  "evtol_public_designs|Public designs are readable by everyone|SELECT", "evtol_public_designs|public_all|ALL", "evtol_reports|public_all|ALL",
  "evtol_user_branding|Users manage own branding|ALL", "evtol_users|public_all|ALL", "evtol_webrtc_signals|public_all|ALL"];

/* ── a small SQL reader ───────────────────────────────────────────────── */
function statements(sql) {
  const out = [];
  let cur = "", i = 0, quote = null, dollar = null;
  while (i < sql.length) {
    const c = sql[i];
    if (dollar) { if (sql.startsWith(dollar, i)) { cur += dollar; i += dollar.length; dollar = null; } else { cur += c; i++; } continue; }
    if (quote) { cur += c; i++; if (c === quote) quote = null; continue; }
    if (c === "-" && sql[i + 1] === "-") { while (i < sql.length && sql[i] !== "\n") i++; continue; }
    if (c === "'" || c === '"') { quote = c; cur += c; i++; continue; }
    const d = /^\$[a-z_]*\$/i.exec(sql.slice(i, i + 20));
    if (d) { dollar = d[0]; cur += dollar; i += dollar.length; continue; }
    if (c === ";") { if (cur.trim()) out.push(cur.replace(/\s+/g, " ").trim()); cur = ""; i++; continue; }
    cur += c; i++;
  }
  if (cur.trim()) out.push(cur.replace(/\s+/g, " ").trim());
  return out;
}
function inParens(s, at) {
  let depth = 0;
  for (let j = at; j < s.length; j++) {
    if (s[j] === "(") depth++;
    else if (s[j] === ")" && --depth === 0) return s.slice(at + 1, j).trim();
  }
  return null;
}
const clause = (s, word) => { const m = new RegExp(`\\b${word} \\(`, "i").exec(s); return m ? inParens(s, m.index + m[0].length - 1) : null; };
function policies(stmts) {
  return stmts.filter((s) => /^create policy /i.test(s)).map((s) => {
    const m = /^create policy ("[^"]+"|\S+) on public\.(\w+) (?:as permissive )?for (\w+) to ([\w, ]+?)(?= using| with check|$)/i.exec(s);
    if (!m) return { bad: s };
    const withCheck = clause(s, "with check");
    const usingText = /\busing \(/i.test(s) ? clause(s.replace(/\bwith check \(.*$/i, ""), "using") : null;
    return { name: m[1].replace(/"/g, ""), table: m[2], cmd: m[3].toUpperCase(), roles: m[4].split(",").map((r) => r.trim().toLowerCase()), using: usingText, check: withCheck, text: s };
  });
}
const grants = (stmts) => stmts.filter((s) => /^(grant|revoke) /i.test(s));
const fn = (stmts, name) => stmts.find((s) => new RegExp(`^create or replace function public\\.${name}\\(`, "i").test(s)) ?? "";

/* ── the checks; each returns [ok, detail] ────────────────────────────── */
function checksFor(F) {
  const P = statements(F.policies), S = statements(F.schema), R = statements(F.rollback);
  const pol = policies(P);
  const G = grants(P), GS = grants(S);
  const byTable = (t) => pol.filter((p) => p.table === t);
  const owner = (c) => !!c && (c.includes(ME) || c === "auth_id = (select auth.uid())" || /public\.collab_is_host\(session_id\)|public\.collab_role\(session_id\)/.test(c));
  const list = [];
  const add = (label, fnc) => { let r; try { r = fnc(); } catch (e) { r = [false, `threw: ${e.message}`]; } list.push({ label, ok: r[0], detail: r[1] }); };

  add("rls-policies.sql runs as one transaction: it opens with begin and closes with commit", () =>
    [P[0] === "begin" && P.at(-1) === "commit" && P.filter((s) => /^(begin|commit|rollback)$/i.test(s)).length === 2, `first "${P[0]}", last "${P.at(-1)}", ${P.length} statements`]);
  add("every rule of the 13 tables is dropped first, and row level security is on for all 13", () => {
    const loop = P.find((s) => s.startsWith("do $$")) ?? "";
    const dropped = [...loop.matchAll(/'(\w+)'/g)].map((m) => m[1]).filter((t) => t !== "public");
    const on = TABLES.filter((t) => P.some((s) => s === `alter table public.${t} enable row level security`));
    return [dropped.sort().join() === TABLES.join() && /drop policy/.test(loop) && on.length === 13, `dropped on ${dropped.length} tables, RLS on for ${on.length}`];
  });
  add("each of the 13 tables has at least one rule, and no rule names any other table", () => {
    const none = TABLES.filter((t) => byTable(t).length === 0), other = pol.filter((p) => !TABLES.includes(p.table));
    return [pol.length >= 30 && none.length === 0 && other.length === 0 && !pol.some((p) => p.bad), `${pol.length} rules` + (none.length ? `; none for ${none.join(", ")}` : "") + (other.length ? `; other tables ${other.map((p) => p.table)}` : "")];
  });
  add("no rule is for everyone: each names anon or authenticated, and anon only ever reads", () => {
    const pub = pol.filter((p) => p.roles.some((r) => !["anon", "authenticated"].includes(r)));
    const anonWrite = pol.filter((p) => p.roles.includes("anon") && p.cmd !== "SELECT");
    return [pub.length === 0 && anonWrite.length === 0, `anon reads in ${pol.filter((p) => p.roles.includes("anon")).map((p) => p.name).join(", ")}` +
      (pub.length ? `; for other roles: ${pub.map((p) => p.name)}` : "") + (anonWrite.length ? `; anon writes: ${anonWrite.map((p) => p.name)}` : "")];
  });
  add("only the leaderboard and the gallery are readable by all; published designs only where is_public", () => {
    const open = pol.filter((p) => p.using === "true" || p.check === "true");
    const ok = open.every((p) => p.cmd === "SELECT" && ["leaderboard_read", "gallery_read"].includes(p.name)) && open.length === 2;
    const pdr = pol.find((p) => p.name === "public_designs_read");
    return [ok && pdr?.using === "is_public = true" && pdr.cmd === "SELECT", `open reads: ${open.map((p) => `${p.name} (${p.cmd})`).join(", ")}; public_designs_read: ${pdr?.using}`];
  });
  add("every rule that adds, changes or deletes rows asks whose row it is", () => {
    const writes = pol.filter((p) => p.cmd !== "SELECT");
    const loose = writes.filter((p) => !((p.cmd === "INSERT" ? true : owner(p.using)) && (p.cmd === "DELETE" ? true : owner(p.check))));
    return [writes.length >= 25 && loose.length === 0, `${writes.length} write rules` + (loose.length ? `; without an owner test: ${loose.map((p) => p.name).join(", ")}` : "")];
  });
  add("every rule that changes rows checks the changed row too, so no row can be handed to someone else", () => {
    const upd = pol.filter((p) => p.cmd === "UPDATE" || p.cmd === "ALL");
    const noCheck = upd.filter((p) => !p.check || p.check !== p.using);
    return [upd.length >= 12 && noCheck.length === 0, `${upd.length} rules` + (noCheck.length ? `; check missing or different: ${noCheck.map((p) => p.name).join(", ")}` : "")];
  });
  add("the account table: no grant to anon, and the signed-in user sees and edits only listed columns of their own row", () => {
    const rev = G.some((s) => s === "revoke all on public.evtol_users from anon, authenticated");
    const sel = G.filter((s) => /^grant select \(/.test(s) && /on public\.evtol_users to authenticated$/.test(s));
    const upd = G.filter((s) => /^grant update \(/.test(s) && /on public\.evtol_users to authenticated$/.test(s));
    const cols = (s) => (s ? s.slice(s.indexOf("(") + 1, s.indexOf(")")).split(",").map((c) => c.trim()) : []);
    const other = G.filter((s) => /public\.evtol_users/.test(s) && /^grant/.test(s) && !sel.includes(s) && !upd.includes(s));
    const users = byTable("evtol_users");
    const own = "auth_id = (select auth.uid())";
    const rulesOk = users.length === 2 && users.every((p) => p.roles.join() === "authenticated" && p.using === own && (p.cmd !== "UPDATE" || p.check === own))
      && users.map((p) => p.cmd).sort().join() === "SELECT,UPDATE";
    return [rev && sel.length === 1 && upd.length === 1 && other.length === 0 && cols(sel[0]).join() === SHOWN.join() && cols(upd[0]).join() === EDITABLE.join() && rulesOk,
      `seen: ${cols(sel[0]).join(",")}; editable: ${cols(upd[0]).join(",")}; rules ${users.map((p) => `${p.name} ${p.cmd}`).join(", ")}`];
  });
  add("designs, reports, notes, branding and AI chats: anon gets nothing, the signed-in user only their own rows", () => {
    const rev = G.find((s) => /^revoke all on public\.evtol_designs, /.test(s) && / from anon$/.test(s)) ?? "";
    const revoked = Object.keys(OWN).filter((t) => rev.includes(`public.${t}`));
    const bad = Object.entries(OWN).filter(([t, n]) => {
      const rules = byTable(t), p = rules[0];
      return rules.length !== 1 || p.name !== n || p.cmd !== "ALL" || p.roles.join() !== "authenticated" || p.using !== `user_id = ${ME}` || p.check !== `user_id = ${ME}`;
    }).map(([t]) => t);
    return [revoked.length === 5 && bad.length === 0, `anon revoked on ${revoked.length} of 5` + (bad.length ? `; wrong rules on ${bad.join(", ")}` : "; one own-rows rule each")];
  });
  add("published designs, the leaderboard and the gallery: anon may only read; writes are the owner's", () => {
    const tables = { evtol_public_designs: "user_id", evtol_leaderboard: "user_id", community_gallery: "owner_id" };
    const bad = Object.entries(tables).filter(([t, col]) => {
      const revoked = G.includes(`revoke insert, update, delete on public.${t} from anon`);
      const w = byTable(t).filter((p) => p.cmd !== "SELECT");
      return !revoked || w.map((p) => p.cmd).sort().join() !== "DELETE,INSERT,UPDATE"
        || !w.every((p) => (p.cmd === "INSERT" || p.using === `${col} = ${ME}`) && (p.cmd === "DELETE" || p.check === `${col} = ${ME}`));
    }).map(([t]) => t);
    return [bad.length === 0, bad.length ? `wrong on ${bad.join(", ")}` : "3 tables: anon writes revoked; add, edit, remove by the owner's id"];
  });
  add("collaboration: anon gets nothing; sessions are seen by host and members; only the host admits; a request starts pending", () => {
    const rev = G.find((s) => /^revoke all on public\.evtol_collab_sessions, /.test(s) && / from anon$/.test(s)) ?? "";
    const r = (n) => pol.find((p) => p.name === n) ?? {};
    const ok = COLLAB.every((t) => rev.includes(`public.${t}`))
      && pol.filter((p) => COLLAB.includes(p.table)).every((p) => p.roles.join() === "authenticated")
      && r("collab_sessions_read").using === `host_id = ${ME} or public.collab_role(session_id) is not null`
      && r("collab_sessions_remove").using === `host_id = ${ME}`
      && r("collab_requests_add").check === `user_id = ${ME} and status = 'pending'`
      && r("collab_requests_answer").using === "public.collab_is_host(session_id)"
      && r("collab_members_add").check === "public.collab_is_host(session_id)"
      && r("collab_members_edit").check === "public.collab_is_host(session_id)"
      && /^from_user = \(select public\.app_uid\(\)\) and \(/.test(r("signals_send").check ?? "")
      && !pol.some((p) => p.table === "evtol_webrtc_signals" && ["UPDATE", "DELETE", "ALL"].includes(p.cmd));
    return [ok, `requests_add: ${r("collab_requests_add").check}; members_add: ${r("collab_members_add").check}; signals: ${pol.filter((p) => p.table === "evtol_webrtc_signals").map((p) => p.cmd).join(",")}`];
  });

  add("auth-schema.sql only adds: every table, column and index is 'if not exists', every function 'or replace'", () => {
    const creates = S.filter((s) => /^(create|alter table)/i.test(s));
    const unsafe = creates.filter((s) => !/^create (table|unique index|index) if not exists|^alter table \S+ (add column if not exists|enable row level security)|^create or replace function/i.test(s));
    const drops = S.filter((s) => /^(drop|truncate|delete)/i.test(s));
    return [creates.length >= 10 && unsafe.length === 0 && drops.length === 0, `${creates.length} statements` + (unsafe.length ? `; not re-runnable: ${unsafe.map((s) => s.slice(0, 60))}` : "") + (drops.length ? `; drops: ${drops.length}` : "")];
  });
  add("the sign-in steps table is closed to the browser: RLS on, no grant to anon or authenticated", () => {
    const t = S.find((s) => /^create table if not exists public\.auth_flows /.test(s)) ?? "";
    const on = S.includes("alter table public.auth_flows enable row level security");
    const rev = GS.includes("revoke all on public.auth_flows from anon, authenticated");
    const anyGrant = [...GS, ...G].filter((s) => /^grant/.test(s) && /auth_flows\b/.test(s) && !/function/.test(s));
    const cols = ["ticket_hash text not null unique", "code_hash text not null", "attempts integer not null default 0", "expires_at timestamptz not null"];
    return [on && rev && anyGrant.length === 0 && cols.every((c) => t.includes(c)) && !/\b(code|ticket|password)\s+text/.test(t.replace(/(code|ticket)_hash/g, "")),
      `RLS ${on ? "on" : "off"}, revoked ${rev}, grants ${anyGrant.length}; stores ${cols.map((c) => c.split(" ")[0]).join(", ")}`];
  });
  add("the database functions run with a fixed search_path, and the counting one only for the server", () => {
    const names = ["auth_flow_attempt", "app_uid", "collab_is_host", "collab_role", "collab_peek", "bump_view"];
    const bad = names.filter((n) => !/security definer set search_path = public as \$\$/.test(fn(S, n)));
    const att = GS.filter((s) => /function public\.auth_flow_attempt/.test(s));
    const attOk = att.includes("revoke all on function public.auth_flow_attempt(uuid) from public, anon, authenticated")
      && att.filter((s) => /^grant/.test(s)).join() === "grant execute on function public.auth_flow_attempt(uuid) to service_role";
    const anonFns = GS.filter((s) => /^grant execute/.test(s) && /\banon\b/.test(s)).map((s) => /public\.(\w+)/.exec(s)[1]);
    return [bad.length === 0 && attOk && anonFns.join() === "bump_view", `${names.length - bad.length} of ${names.length} pinned; anon may run: ${anonFns.join(", ")}` + (bad.length ? `; not pinned: ${bad.join(", ")}` : "") + (attOk ? "" : "; auth_flow_attempt open")];
  });
  add("app_uid finds the account by the signed-in Supabase Auth id, and nothing else", () => {
    const f = fn(S, "app_uid");
    return [/returns text language sql stable security definer set search_path = public as \$\$ select id from public\.evtol_users where auth_id = auth\.uid\(\) limit 1 \$\$$/.test(f), f.slice(0, 160)];
  });
  add("collab_peek shows only a session's id and host name; bump_view counts only public designs", () => {
    const peek = fn(S, "collab_peek"), bump = fn(S, "bump_view");
    return [/returns table \(session_id text, host_name text\)/.test(peek) && /select s\.session_id, s\.host_name from public\.evtol_collab_sessions s where s\.session_id = p_sid \$\$$/.test(peek)
      && /set view_count = coalesce\(view_count, 0\) \+ 1 where share_id = p_share_id and is_public = true \$\$$/.test(bump),
    `${peek.slice(peek.indexOf("returns"), peek.indexOf("returns") + 50)}; ${bump.slice(bump.indexOf("update"), bump.indexOf("update") + 40)}…`];
  });
  add("old gallery rows: the owner moves from the email to the account id, and the emails are blanked", () => {
    const i1 = S.findIndex((s) => s.startsWith("alter table public.community_gallery add column if not exists owner_id text"));
    const i2 = S.findIndex((s) => /^update public\.community_gallery g set owner_id = u\.id from public\.evtol_users u where g\.owner_id is null and g\.owner_token like '%@%' and lower\(g\.owner_token\) = lower\(u\.email\)$/.test(s));
    const i3 = S.findIndex((s) => s === "update public.community_gallery set owner_token = null where owner_token like '%@%'");
    return [i1 >= 0 && i2 > i1 && i3 > i2, `column ${i1}, owner moved ${i2}, emails blanked ${i3}`];
  });
  add("rls-rollback.sql puts back exactly the 23 rules and the grants the live database had", () => {
    const old = policies(R).map((p) => `${p.table}|${p.name}|${p.cmd}`).sort();
    const grant = R.find((s) => /^grant select, insert, update, delete on /.test(s)) ?? "";
    const gt = [...grant.matchAll(/public\.(\w+)/g)].map((m) => m[1]).sort();
    const missing = OLD_RULES.filter((r) => !old.includes(r)), extra = old.filter((r) => !OLD_RULES.includes(r));
    return [R[0] === "begin" && R.at(-1) === "commit" && missing.length === 0 && extra.length === 0 && gt.join() === TABLES.filter((t) => t !== "evtol_ai_chat").join() && / to anon, authenticated$/.test(grant),
      `${old.length} rules, grants on ${gt.length} tables` + (missing.length ? `; missing ${missing.join("; ")}` : "") + (extra.length ? `; extra ${extra.join("; ")}` : "")];
  });

  add("rls-check.sql, run on a real database, can keep nothing: no commit, and its last statement always raises", () => {
    const C = statements(F.check);
    const last = C.at(-1) ?? "";
    const commits = C.filter((s) => /^(commit|end|release|savepoint)\b/i.test(s) || /\bcommit\b/i.test(s.replace(/'[^']*'/g, "")));
    const untouched = TABLES.filter((t) => !new RegExp(`public\\.${t}\\b`).test(F.check));
    const asA = C.filter((s) => /^set local role authenticated$/.test(s)).length, asAnon = C.filter((s) => s === "set local role anon").length;
    const checks = C.filter((s) => /^select rlscheck\.(denied|allowed|touches|sees|gives)\(/.test(s)).length;
    return [C[0] === "begin" && commits.length === 0 && /^do \$\$ begin raise exception 'RLS CHECK PASSED: % checks \(nothing kept\)'/.test(last)
      && untouched.length === 0 && asA >= 2 && asAnon === 1 && checks >= 80,
      `${checks} checks, ${asA} times as a user, ${asAnon} signed out` + (commits.length ? `; COMMITS: ${commits.join("; ")}` : "")
        + (untouched.length ? `; tables not tried: ${untouched.join(", ")}` : "") + `; ends: ${last.slice(0, 60)}`];
  });

  /* against the site's own code */
  add("every table the site's code calls has its rules here", () => {
    const tables = new Set();
    for (const p of F.src) {
      const c = p.text;
      for (const m of c.matchAll(/(?:rest\/v1\/|(?:dbGet|dbPost|dbPatch|sbFetch)\([`"'])([a-z_]+)(?=[?`"'])/g)) if (m[1] !== "rpc") tables.add(m[1]);
      for (const m of c.matchAll(/const TABLE\s*=\s*"([a-z_]+)"/g)) tables.add(m[1]);
    }
    const uncovered = [...tables].filter((t) => !TABLES.includes(t) || byTable(t).length === 0);
    return [tables.size >= 10 && uncovered.length === 0, `${tables.size} tables: ${[...tables].sort().join(", ")}` + (uncovered.length ? `; NOT COVERED: ${uncovered.join(", ")}` : "")];
  });
  add("the account columns the page and the server ask for are exactly the columns granted", () => {
    const page = /const PROFILE_COLUMNS\s*=\s*"([^"]+)"/.exec(F.auth)?.[1] ?? "";
    const server = /PROFILE_COLUMNS = Object\.freeze\(\s*\[([^\]]+)\]/.exec(F.handler)?.[1].replace(/["\s]/g, "") ?? "";
    const sel = G.find((s) => /^grant select \(/.test(s) && /public\.evtol_users/.test(s)) ?? "";
    const granted = sel.slice(sel.indexOf("(") + 1, sel.indexOf(")")).replace(/\s/g, "");
    return [page === granted && server === granted && !/pw_hash|auth_id/.test(granted), `page ${page}; server ${server}`];
  });
  add("the database functions the page calls exist and may be run by the signed-in user", () => {
    const called = [...new Set(F.src.flatMap((p) => [...p.text.matchAll(/dbRpc\("([a-z_]+)"|rpc\/([a-z_]+)/g)].map((m) => m[1] ?? m[2])))].sort();
    const runnable = called.filter((n) => fn(S, n) && GS.some((s) => s.startsWith(`grant execute on function public.${n}(`) && /\bauthenticated\b/.test(s)));
    return [called.length >= 2 && runnable.length === called.length, `called: ${called.join(", ")}; runnable: ${runnable.join(", ")}`];
  });
  return list;
}

/* ── run ──────────────────────────────────────────────────────────────── */
const walk = (d) => readdirSync(join(ROOT, d)).flatMap((f) => { const p = `${d}/${f}`; return statSync(join(ROOT, p)).isDirectory() ? walk(p) : [p]; });
const FILES = {
  policies: read("supabase/rls-policies.sql"), schema: read("supabase/auth-schema.sql"), rollback: read("supabase/rls-rollback.sql"),
  check: read("supabase/rls-check.sql"),
  auth: read("src/AuthSystem.jsx"), handler: read("supabase/functions/auth/handler.js"),
  src: walk("src").filter((p) => /\.(js|jsx)$/.test(p)).map((p) => ({ p, text: read(p) })),
};

let passes = 0;
const fails = [];
const check = (ok, label, detail) => {
  console.log((ok ? "  PASS  " : "  FAIL  ") + label);
  if (detail) console.log("          " + detail);
  if (ok) passes++; else fails.push(label);
};
console.log("DATABASE RULES GATE (CHG-134)");
console.log("=".repeat(78));
for (const r of checksFor(FILES)) check(r.ok, r.label, r.detail);

const MUTANTS = [
  ["policies", "the commit left off", "\ncommit;", "\n"],
  ["policies", "RLS left off one table", "alter table public.evtol_designs         enable row level security;", ""],
  ["policies", "a table left out of the drop loop", "'evtol_notifs',", ""],
  ["policies", "anon may read the account table", "create policy users_read_own on public.evtol_users for select to authenticated", "create policy users_read_own on public.evtol_users for select to anon, authenticated"],
  ["policies", "every account row readable", "create policy users_read_own on public.evtol_users for select to authenticated\n  using (auth_id = (select auth.uid()));", "create policy users_read_own on public.evtol_users for select to authenticated\n  using (true);"],
  ["policies", "the password hash column granted", "grant select (id, email,", "grant select (id, pw_hash, email,"],
  ["policies", "the email made editable", "grant update (first_name,", "grant update (email, first_name,"],
  ["policies", "the account table left with its old grants", "revoke all on public.evtol_users from anon, authenticated;", ""],
  ["policies", "anyone's designs readable", "create policy designs_own on public.evtol_designs for all to authenticated\n  using (user_id = (select public.app_uid()))", "create policy designs_own on public.evtol_designs for all to authenticated\n  using (true)"],
  ["policies", "anon keeps the AI chats", "public.evtol_user_branding, public.evtol_ai_chat from anon;", "public.evtol_user_branding from anon;"],
  ["policies", "a rule for everyone", "create policy reports_own on public.evtol_reports for all to authenticated", "create policy reports_own on public.evtol_reports for all to public"],
  ["policies", "anon may publish", "create policy public_designs_add on public.evtol_public_designs for insert to authenticated", "create policy public_designs_add on public.evtol_public_designs for insert to anon, authenticated"],
  ["policies", "private designs shown", "using (is_public = true);", "using (true);"],
  ["policies", "a gallery entry handed to someone else", "using (owner_id = (select public.app_uid())) with check (owner_id = (select public.app_uid()));", "using (owner_id = (select public.app_uid()));"],
  ["policies", "anyone may delete gallery entries", "create policy gallery_remove on public.community_gallery for delete to authenticated\n  using (owner_id = (select public.app_uid()));", "create policy gallery_remove on public.community_gallery for delete to authenticated\n  using (true);"],
  ["policies", "anon writes the leaderboard", "revoke insert, update, delete on public.evtol_leaderboard from anon;", ""],
  ["policies", "a request admitted by its sender", "with check (user_id = (select public.app_uid()) and status = 'pending');", "with check (user_id = (select public.app_uid()));"],
  ["policies", "members added by anyone", "create policy collab_members_add on public.evtol_collab_members for insert to authenticated\n  with check (public.collab_is_host(session_id));", "create policy collab_members_add on public.evtol_collab_members for insert to authenticated\n  with check (true);"],
  ["policies", "sessions seen by all", "using (host_id = (select public.app_uid()) or public.collab_role(session_id) is not null);", "using (true);"],
  ["policies", "signals sent in another's name", "with check (from_user = (select public.app_uid())\n              and (", "with check ((true)\n              and ("],
  ["policies", "the rules for one table dropped", "create policy branding_own on public.evtol_user_branding for all to authenticated\n  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));", ""],
  ["schema", "the sign-in steps readable", "revoke all on public.auth_flows from anon, authenticated;", "grant select on public.auth_flows to authenticated;"],
  ["schema", "RLS off for the sign-in steps", "alter table public.auth_flows enable row level security;", ""],
  ["schema", "the code kept as it is", "code_hash     text not null,", "code          text not null,"],
  ["schema", "the counting function open to all", "grant execute on function public.auth_flow_attempt(uuid) to service_role;", "grant execute on function public.auth_flow_attempt(uuid) to service_role, authenticated;"],
  ["schema", "a function without its search_path", "create or replace function public.app_uid() returns text\nlanguage sql stable security definer set search_path = public as $$", "create or replace function public.app_uid() returns text\nlanguage sql stable security definer as $$"],
  ["schema", "app_uid by email", "select id from public.evtol_users where auth_id = auth.uid() limit 1", "select id from public.evtol_users where email = auth.email() limit 1"],
  ["schema", "the peek shows the host's id", "returns table (session_id text, host_name text)", "returns table (session_id text, host_name text, host_id text)"],
  ["schema", "views counted on private designs", "where share_id = p_share_id and is_public = true", "where share_id = p_share_id"],
  ["schema", "the gallery emails kept", "update public.community_gallery set owner_token = null where owner_token like '%@%';", ""],
  ["schema", "a table that is replaced", "create table if not exists public.evtol_ai_chat (", "create table public.evtol_ai_chat ("],
  ["schema", "collab_peek open to anon", "revoke all on function public.collab_peek(text) from public, anon;\ngrant execute on function public.collab_peek(text) to authenticated, service_role;", "grant execute on function public.collab_peek(text) to anon, authenticated, service_role;"],
  ["rollback", "the rollback misses a rule", "create policy \"public_all\" on public.evtol_notifs as permissive for ALL to public using (true) with check (true);", ""],
  ["check", "the staging check commits", "-- the verdict, as an error, so that nothing above is kept\n", "commit;\n-- the verdict, as an error, so that nothing above is kept\n"],
  ["check", "the staging check ends without its error", "do $$ begin\n  raise exception 'RLS CHECK PASSED: % checks (nothing kept)', current_setting('rlscheck.n');\nend $$;", "select 'RLS CHECK PASSED';"],
  ["check", "the staging check never signs out", "set local role anon;", "set local role authenticated;"],
  ["check", "the staging check leaves out the signals", "public.evtol_webrtc_signals", "public.evtol_webrtc_signal", "all"],
  ["auth", "the page asks for a column it is not allowed", "const PROFILE_COLUMNS=\"id,email,", "const PROFILE_COLUMNS=\"id,auth_id,email,"],
];
console.log("\nMutants");
let killed = 0;
for (const [file, label, from, to, all] of MUTANTS) {
  const F = { ...FILES };
  const n = F[file].split(from).length - 1;
  if (all ? n < 1 : n !== 1) { check(false, `mutant applies: ${label}`, `"${from.slice(0, 70)}" is not in ${file} ${all ? "at all" : "exactly once"}`); continue; }
  F[file] = all ? F[file].replaceAll(from, to) : F[file].replace(from, to);
  const caught = checksFor(F).filter((r) => !r.ok).map((r) => r.label);
  if (caught.length) killed++;
  check(caught.length > 0, `mutant caught: ${label}`, caught.length ? `by: ${caught[0].slice(0, 90)}${caught.length > 1 ? ` (+${caught.length - 1})` : ""}` : "NO CHECK FAILED");
}
console.log("=".repeat(78));
console.log(`${passes} passed, ${fails.length} failed (${killed} of ${MUTANTS.length} mutants caught)`);
if (fails.length) console.log("FAILED:\n  " + fails.join("\n  "));
console.log(fails.length ? "DATABASE RULES GATE FAILED" : "DATABASE RULES GATE PASSED");
process.exit(fails.length ? 1 : 0);
