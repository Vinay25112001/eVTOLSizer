-- =====================================================================
-- WHAT THE DATABASE RULES LET EACH VISITOR DO, TRIED ON A REAL DATABASE
-- =====================================================================
-- CHG-134. Run it after auth-schema.sql and rls-policies.sql:
--
--   npx supabase db query --remote=<project-ref> -f supabase/rls-check.sql
--
-- It adds test rows for two accounts, A and B (ids starting 'rlstest-',
-- addresses at example.test), then acts as A, as B and as a signed-out
-- visitor, the way the site's own requests do. That includes the "insert, or
-- update if it exists" writes the site sends.
--
-- It NEVER KEEPS ANYTHING. Everything runs in one transaction, there is no
-- commit, and the last statement always raises an error, which makes the
-- database undo the whole transaction. The error carries the verdict:
--   RLS CHECK PASSED: <n> checks (nothing kept)
--   RLS CHECK FAILED: <which check> ...
-- The first broken rule stops the run with its name.
-- =====================================================================
begin;

create schema rlscheck;
grant usage on schema rlscheck to anon, authenticated;

create function rlscheck.ok() returns void language plpgsql as $$
begin
  perform set_config('rlscheck.n', (coalesce(nullif(current_setting('rlscheck.n', true), ''), '0')::int + 1)::text, true);
end $$;
-- the statement must be refused by a rule or a missing grant
create function rlscheck.denied(label text, stmt text) returns void language plpgsql as $$
begin
  begin
    execute stmt;
  exception when insufficient_privilege then
    perform rlscheck.ok();
    return;
  end;
  raise exception 'RLS CHECK FAILED: % (it was allowed)', label;
end $$;
-- the statement must run
create function rlscheck.allowed(label text, stmt text) returns void language plpgsql as $$
begin
  execute stmt;
  perform rlscheck.ok();
exception when others then
  if sqlerrm like 'RLS CHECK FAILED%' then raise; end if;
  raise exception 'RLS CHECK FAILED: % (refused: %)', label, sqlerrm;
end $$;
-- an update or delete must touch exactly this many rows
create function rlscheck.touches(label text, stmt text, expected int) returns void language plpgsql as $$
declare n int;
begin
  execute stmt;
  get diagnostics n = row_count;
  if n <> expected then raise exception 'RLS CHECK FAILED: % (% rows, expected %)', label, n, expected; end if;
  perform rlscheck.ok();
end $$;
-- a query must return exactly this many rows
create function rlscheck.sees(label text, query text, expected int) returns void language plpgsql as $$
declare n int;
begin
  execute 'select count(*) from (' || query || ') q' into n;
  if n <> expected then raise exception 'RLS CHECK FAILED: % (% rows, expected %)', label, n, expected; end if;
  perform rlscheck.ok();
end $$;
-- a query must return this one value
create function rlscheck.gives(label text, query text, expected text) returns void language plpgsql as $$
declare v text;
begin
  execute query into v;
  if v is distinct from expected then raise exception 'RLS CHECK FAILED: % (got %, expected %)', label, v, expected; end if;
  perform rlscheck.ok();
end $$;
grant execute on all functions in schema rlscheck to anon, authenticated;

-- ── the test rows (as the database owner, so the rules do not apply) ──
insert into public.evtol_users (id, email, first_name, last_name, username, pw_hash, provider, created_at, auth_id) values
  ('rlstest-a', 'rls-a@example.test', 'Ann', 'A', 'rlstest_ann', 'auth', null, now()::text, '00000000-0000-4000-8000-0000000000a1'),
  ('rlstest-b', 'rls-b@example.test', 'Ben', 'B', 'rlstest_ben', 'auth', null, now()::text, '00000000-0000-4000-8000-0000000000b1');
insert into public.evtol_designs (id, user_id, name) values ('rlstest-da', 'rlstest-a', 'A'), ('rlstest-db', 'rlstest-b', 'B');
insert into public.evtol_reports (id, user_id, name) values ('rlstest-ra', 'rlstest-a', 'A'), ('rlstest-rb', 'rlstest-b', 'B');
insert into public.evtol_notifs (id, user_id, title) values ('rlstest-na', 'rlstest-a', 'A'), ('rlstest-nb', 'rlstest-b', 'B');
insert into public.evtol_user_branding (user_id, branding_json) values ('rlstest-b', '{}');
insert into public.evtol_ai_chat (user_id, messages_json) values ('rlstest-b', '[]');
insert into public.evtol_public_designs (id, user_id, share_id, name, is_public, view_count) values
  ('rlstest-pa', 'rlstest-a', 'rlstest-sa', 'A public', true, 0),
  ('rlstest-pb', 'rlstest-b', 'rlstest-sb', 'B private', false, 0),
  ('rlstest-pc', 'rlstest-b', 'rlstest-sc', 'B public', true, 0);
insert into public.evtol_leaderboard (id, user_id, name) values ('rlstest-la', 'rlstest-a', 'A'), ('rlstest-lb', 'rlstest-b', 'B');
insert into public.community_gallery (name, owner_id) values ('rlstest-ga', 'rlstest-a'), ('rlstest-gb', 'rlstest-b');
insert into public.evtol_collab_sessions (session_id, host_id, host_name, state_json) values
  ('rlstest-s1', 'rlstest-a', 'Ann', '{}'), ('rlstest-s2', 'rlstest-b', 'Ben', '{}');
insert into public.auth_flows (ticket_hash, purpose, email, code_hash, code_sent_at, expires_at) values
  ('rlstest-ticket', 'login', 'rls-a@example.test', 'rlstest-code', now(), now() + interval '30 minutes');

-- ── as A ──────────────────────────────────────────────────────────────
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
select rlscheck.gives('A is found by the signed-in id', 'select public.app_uid()', 'rlstest-a');
select rlscheck.sees('A reads only A''s account row', 'select id from public.evtol_users', 1);
select rlscheck.denied('A reads a password hash', 'select pw_hash from public.evtol_users');
select rlscheck.denied('A reads the Supabase Auth id', 'select auth_id from public.evtol_users');
select rlscheck.touches('A edits A''s name', 'update public.evtol_users set first_name = ''Anna'' where id = ''rlstest-a''', 1);
select rlscheck.touches('A edits B''s name', 'update public.evtol_users set first_name = ''x'' where id = ''rlstest-b''', 0);
select rlscheck.denied('A changes A''s email', 'update public.evtol_users set email = ''x@example.test'' where id = ''rlstest-a''');
select rlscheck.denied('A changes A''s password hash', 'update public.evtol_users set pw_hash = ''x'' where id = ''rlstest-a''');
select rlscheck.denied('A adds an account', 'insert into public.evtol_users (id, email) values (''rlstest-x'', ''x@example.test'')');
select rlscheck.denied('A deletes an account', 'delete from public.evtol_users where id = ''rlstest-b''');

select rlscheck.sees('A reads only A''s designs', 'select id from public.evtol_designs where id like ''rlstest-%''', 1);
select rlscheck.touches('A edits B''s design', 'update public.evtol_designs set name = ''x'' where id = ''rlstest-db''', 0);
select rlscheck.touches('A deletes B''s design', 'delete from public.evtol_designs where id = ''rlstest-db''', 0);
select rlscheck.denied('A saves a design as B', 'insert into public.evtol_designs (id, user_id) values (''rlstest-dx'', ''rlstest-b'')');
select rlscheck.allowed('A saves a design (insert or update, as the site sends it)',
  'insert into public.evtol_designs (id, user_id, name) values (''rlstest-da'', ''rlstest-a'', ''A2'') on conflict (id) do update set name = excluded.name returning id');
select rlscheck.denied('A overwrites B''s design through insert-or-update',
  'insert into public.evtol_designs (id, user_id, name) values (''rlstest-db'', ''rlstest-a'', ''x'') on conflict (id) do update set name = excluded.name, user_id = excluded.user_id');
select rlscheck.sees('A reads only A''s reports', 'select id from public.evtol_reports where id like ''rlstest-%''', 1);
select rlscheck.sees('A reads only A''s notes', 'select id from public.evtol_notifs where id like ''rlstest-%''', 1);
select rlscheck.denied('A sends B a note', 'insert into public.evtol_notifs (id, user_id, title) values (''rlstest-nx'', ''rlstest-b'', ''x'')');
select rlscheck.sees('A reads no one else''s branding', 'select user_id from public.evtol_user_branding where user_id like ''rlstest-%''', 0);
select rlscheck.allowed('A saves A''s branding (insert or update)',
  'insert into public.evtol_user_branding (user_id, branding_json) values (''rlstest-a'', ''{}'') on conflict (user_id) do update set branding_json = excluded.branding_json returning user_id');
select rlscheck.sees('A reads no one else''s AI chat', 'select user_id from public.evtol_ai_chat where user_id like ''rlstest-%''', 0);
select rlscheck.allowed('A saves A''s AI chat (insert or update)',
  'insert into public.evtol_ai_chat (user_id, messages_json) values (''rlstest-a'', ''[]'') on conflict (user_id) do update set messages_json = excluded.messages_json returning user_id');

select rlscheck.sees('A reads public designs and A''s own, not B''s private one', 'select id from public.evtol_public_designs where id like ''rlstest-%''', 2);
select rlscheck.touches('A edits B''s published design', 'update public.evtol_public_designs set name = ''x'' where id = ''rlstest-pc''', 0);
select rlscheck.denied('A publishes as B', 'insert into public.evtol_public_designs (id, user_id, share_id) values (''rlstest-px'', ''rlstest-b'', ''rlstest-sx'')');
select rlscheck.allowed('A publishes a design', 'insert into public.evtol_public_designs (id, user_id, share_id, is_public) values (''rlstest-py'', ''rlstest-a'', ''rlstest-sy'', true) returning id');
select rlscheck.allowed('A counts a view of B''s public design', 'select public.bump_view(''rlstest-sc'')');
select rlscheck.allowed('A tries to count a view of B''s private design', 'select public.bump_view(''rlstest-sb'')');

select rlscheck.sees('A reads the whole leaderboard', 'select id from public.evtol_leaderboard where id like ''rlstest-%''', 2);
select rlscheck.touches('A edits B''s leaderboard entry', 'update public.evtol_leaderboard set name = ''x'' where id = ''rlstest-lb''', 0);
select rlscheck.touches('A deletes B''s leaderboard entry', 'delete from public.evtol_leaderboard where id = ''rlstest-lb''', 0);
select rlscheck.denied('A enters the leaderboard as B', 'insert into public.evtol_leaderboard (id, user_id) values (''rlstest-lx'', ''rlstest-b'')');
select rlscheck.allowed('A enters the leaderboard (insert or update)',
  'insert into public.evtol_leaderboard (id, user_id, name) values (''rlstest-la'', ''rlstest-a'', ''A2'') on conflict (id) do update set name = excluded.name returning id');

select rlscheck.sees('A reads the whole gallery', 'select id from public.community_gallery where name like ''rlstest-%''', 2);
select rlscheck.touches('A edits B''s gallery entry', 'update public.community_gallery set name = ''rlstest-x'' where name = ''rlstest-gb''', 0);
select rlscheck.touches('A deletes B''s gallery entry', 'delete from public.community_gallery where name = ''rlstest-gb''', 0);
select rlscheck.denied('A publishes to the gallery as B', 'insert into public.community_gallery (name, owner_id) values (''rlstest-gx'', ''rlstest-b'')');
select rlscheck.allowed('A publishes to the gallery', 'insert into public.community_gallery (name, owner_id) values (''rlstest-gy'', ''rlstest-a'') returning id');

select rlscheck.sees('A reads A''s session, not B''s', 'select session_id from public.evtol_collab_sessions where session_id like ''rlstest-%''', 1);
select rlscheck.gives('A sees the host name of B''s session through collab_peek', 'select host_name from public.collab_peek(''rlstest-s2'')', 'Ben');
select rlscheck.touches('A edits B''s session', 'update public.evtol_collab_sessions set state_json = ''x'' where session_id = ''rlstest-s2''', 0);
select rlscheck.denied('A asks to join as accepted', 'insert into public.evtol_collab_requests (id, session_id, user_id, status) values (''rlstest-qx'', ''rlstest-s2'', ''rlstest-a'', ''accepted'')');
select rlscheck.denied('A asks to join as B', 'insert into public.evtol_collab_requests (id, session_id, user_id, status) values (''rlstest-qy'', ''rlstest-s2'', ''rlstest-b'', ''pending'')');
select rlscheck.allowed('A asks to join B''s session (insert or update)',
  'insert into public.evtol_collab_requests (id, session_id, user_id, display_name, status) values (''rlstest-q1'', ''rlstest-s2'', ''rlstest-a'', ''Ann'', ''pending'') on conflict (id) do update set status = excluded.status returning id');
select rlscheck.touches('A accepts A''s own request', 'update public.evtol_collab_requests set status = ''accepted'' where id = ''rlstest-q1''', 0);
select rlscheck.denied('A makes A a member of B''s session', 'insert into public.evtol_collab_members (id, session_id, user_id, role) values (''rlstest-s2_rlstest-a'', ''rlstest-s2'', ''rlstest-a'', ''editor'')');
select rlscheck.denied('A signals into B''s session', 'insert into public.evtol_webrtc_signals (id, session_id, from_user, to_user, type, created_at) values (''rlstest-g1'', ''rlstest-s2'', ''rlstest-a'', ''rlstest-b'', ''offer'', now()::text)');
select rlscheck.denied('A signals in B''s name', 'insert into public.evtol_webrtc_signals (id, session_id, from_user, to_user, type, created_at) values (''rlstest-g2'', ''rlstest-s1'', ''rlstest-b'', ''rlstest-a'', ''offer'', now()::text)');
select rlscheck.allowed('A signals in A''s own session (insert or update, as the site sends it)',
  'insert into public.evtol_webrtc_signals (id, session_id, from_user, to_user, type, created_at) values (''rlstest-g3'', ''rlstest-s1'', ''rlstest-a'', ''rlstest-b'', ''offer'', now()::text) on conflict (id) do update set payload = excluded.payload returning id');

select rlscheck.denied('A reads the sign-in steps', 'select id from public.auth_flows');
select rlscheck.denied('A counts a code attempt', 'select public.auth_flow_attempt(gen_random_uuid())');

-- ── as B, the host of rlstest-s2 ─────────────────────────────────────
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
select rlscheck.gives('B is found by the signed-in id', 'select public.app_uid()', 'rlstest-b');
select rlscheck.sees('B sees A''s request to join', 'select id from public.evtol_collab_requests where session_id = ''rlstest-s2''', 1);
select rlscheck.touches('B accepts it', 'update public.evtol_collab_requests set status = ''accepted'' where id = ''rlstest-q1''', 1);
select rlscheck.allowed('B makes A a viewer (insert or update, as the site sends it)',
  'insert into public.evtol_collab_members (id, session_id, user_id, display_name, role) values (''rlstest-s2_rlstest-a'', ''rlstest-s2'', ''rlstest-a'', ''Ann'', ''viewer'') on conflict (id) do update set role = excluded.role returning id');
select rlscheck.sees('B still reads only B''s designs', 'select id from public.evtol_designs where id like ''rlstest-%''', 1);

-- ── as A, now a viewer of rlstest-s2 ─────────────────────────────────
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
select rlscheck.sees('A, a member now, reads B''s session', 'select session_id from public.evtol_collab_sessions where session_id like ''rlstest-%''', 2);
select rlscheck.touches('A, a viewer, edits B''s session', 'update public.evtol_collab_sessions set state_json = ''x'' where session_id = ''rlstest-s2''', 0);
select rlscheck.touches('A, a viewer, makes A an editor', 'update public.evtol_collab_members set role = ''editor'' where id = ''rlstest-s2_rlstest-a''', 0);
select rlscheck.allowed('A, a member, signals in B''s session',
  'insert into public.evtol_webrtc_signals (id, session_id, from_user, to_user, type, created_at) values (''rlstest-g4'', ''rlstest-s2'', ''rlstest-a'', ''rlstest-b'', ''answer'', now()::text) on conflict (id) do update set payload = excluded.payload returning id');

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000b1","role":"authenticated"}', true);
select rlscheck.touches('B makes A an editor', 'update public.evtol_collab_members set role = ''editor'' where id = ''rlstest-s2_rlstest-a''', 1);

reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-4000-8000-0000000000a1","role":"authenticated"}', true);
select rlscheck.touches('A, an editor now, edits B''s session', 'update public.evtol_collab_sessions set state_json = ''{"a":1}'' where session_id = ''rlstest-s2''', 1);
select rlscheck.touches('A, an editor, deletes B''s session', 'delete from public.evtol_collab_sessions where session_id = ''rlstest-s2''', 0);
select rlscheck.touches('A leaves B''s session', 'delete from public.evtol_collab_members where id = ''rlstest-s2_rlstest-a''', 1);

-- ── signed out ───────────────────────────────────────────────────────
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;
select rlscheck.denied('a visitor reads the account table', 'select id from public.evtol_users');
select rlscheck.denied('a visitor reads designs', 'select id from public.evtol_designs');
select rlscheck.denied('a visitor reads notes', 'select id from public.evtol_notifs');
select rlscheck.denied('a visitor reads AI chats', 'select user_id from public.evtol_ai_chat');
select rlscheck.denied('a visitor reads sessions', 'select session_id from public.evtol_collab_sessions');
select rlscheck.denied('a visitor reads join requests', 'select id from public.evtol_collab_requests');
select rlscheck.denied('a visitor reads signals', 'select id from public.evtol_webrtc_signals');
select rlscheck.sees('a visitor reads public designs only', 'select id from public.evtol_public_designs where id like ''rlstest-%''', 3);
select rlscheck.sees('a visitor reads the leaderboard', 'select id from public.evtol_leaderboard where id like ''rlstest-%''', 2);
select rlscheck.sees('a visitor reads the gallery', 'select id from public.community_gallery where name like ''rlstest-%''', 3);
select rlscheck.denied('a visitor writes the leaderboard', 'insert into public.evtol_leaderboard (id, user_id) values (''rlstest-lz'', ''rlstest-a'')');
select rlscheck.denied('a visitor writes the gallery', 'insert into public.community_gallery (name) values (''rlstest-gz'')');
select rlscheck.denied('a visitor publishes a design', 'insert into public.evtol_public_designs (id, share_id) values (''rlstest-pz'', ''rlstest-sz'')');
select rlscheck.denied('a visitor changes a view count by hand', 'update public.evtol_public_designs set view_count = 999 where id = ''rlstest-pc''');
select rlscheck.allowed('a visitor counts a view', 'select public.bump_view(''rlstest-sc'')');
select rlscheck.denied('a visitor peeks at a session', 'select * from public.collab_peek(''rlstest-s2'')');
select rlscheck.denied('a visitor asks for an account id', 'select public.app_uid()');
select rlscheck.denied('a visitor reads the sign-in steps', 'select id from public.auth_flows');

-- ── what the database holds now (as the owner) ───────────────────────
reset role;
select rlscheck.gives('two views counted on B''s public design', 'select view_count::text from public.evtol_public_designs where id = ''rlstest-pc''', '2');
select rlscheck.gives('none on B''s private design', 'select view_count::text from public.evtol_public_designs where id = ''rlstest-pb''', '0');
select rlscheck.gives('A''s name changed', 'select first_name from public.evtol_users where id = ''rlstest-a''', 'Anna');
select rlscheck.gives('B''s design untouched', 'select name || ''/'' || user_id from public.evtol_designs where id = ''rlstest-db''', 'B/rlstest-b');
select rlscheck.gives('B''s session edited by A as editor only', 'select state_json from public.evtol_collab_sessions where session_id = ''rlstest-s2''', '{"a":1}');

-- the verdict, as an error, so that nothing above is kept
do $$ begin
  raise exception 'RLS CHECK PASSED: % checks (nothing kept)', current_setting('rlscheck.n');
end $$;
