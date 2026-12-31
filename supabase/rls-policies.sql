-- =====================================================================
-- CHG-134 STEP 2 OF 2: CLOSE THE TABLES
-- =====================================================================
-- Before CHG-134 every table had a policy "using (true)" for everyone, so
-- the public key in the site's bundle could read every account's email,
-- mobile and password hash, and change or delete any row. This file drops
-- every policy on the site's tables and puts these in their place:
--
--   evtol_users            the signed-in account reads and edits its own row, and
--                          only the columns below; pw_hash and auth_id never.
--                          Accounts are made and passwords changed only by the
--                          auth function (secret key).
--   evtol_designs, evtol_reports, evtol_notifs, evtol_user_branding,
--   evtol_ai_chat          own rows only, signed in.
--   evtol_public_designs   anyone reads the public ones; the owner writes; a view
--                          is counted through bump_view().
--   evtol_leaderboard      anyone reads; the owner writes its own entries.
--   community_gallery      anyone reads; a signed-in account publishes, and
--                          edits or removes only what it published (owner_id).
--   evtol_collab_*         signed in; the host and the session's members only.
--   evtol_webrtc_signals   the host and the session's members only.
--
-- RUN THIS ONLY AFTER the CHG-134 site is live and supabase/auth-schema.sql
-- has run: the site from before CHG-134 sends no user token, so every one
-- of its database calls fails once this has run.
-- Undo: supabase/rls-rollback.sql puts the old policies back.
-- It runs as one transaction: either all of it happens or none.
-- =====================================================================
begin;

-- Every existing policy on these tables goes, whatever it was called.
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname from pg_policies
     where schemaname = 'public' and tablename in (
       'community_gallery', 'evtol_ai_chat', 'evtol_collab_members', 'evtol_collab_requests',
       'evtol_collab_sessions', 'evtol_designs', 'evtol_leaderboard', 'evtol_notifs',
       'evtol_public_designs', 'evtol_reports', 'evtol_user_branding', 'evtol_users',
       'evtol_webrtc_signals')
  loop
    execute format('drop policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
  end loop;
end $$;

alter table public.community_gallery     enable row level security;
alter table public.evtol_ai_chat         enable row level security;
alter table public.evtol_collab_members  enable row level security;
alter table public.evtol_collab_requests enable row level security;
alter table public.evtol_collab_sessions enable row level security;
alter table public.evtol_designs         enable row level security;
alter table public.evtol_leaderboard     enable row level security;
alter table public.evtol_notifs          enable row level security;
alter table public.evtol_public_designs  enable row level security;
alter table public.evtol_reports         enable row level security;
alter table public.evtol_user_branding   enable row level security;
alter table public.evtol_users           enable row level security;
alter table public.evtol_webrtc_signals  enable row level security;

-- ── evtol_users: own row, chosen columns ─────────────────────────────
revoke all on public.evtol_users from anon, authenticated;
grant select (id, email, first_name, last_name, username, mobile, org, provider, avatar, created_at)
  on public.evtol_users to authenticated;
grant update (first_name, last_name, username, mobile, org, avatar)
  on public.evtol_users to authenticated;
create policy users_read_own on public.evtol_users for select to authenticated
  using (auth_id = (select auth.uid()));
create policy users_edit_own on public.evtol_users for update to authenticated
  using (auth_id = (select auth.uid())) with check (auth_id = (select auth.uid()));

-- ── own rows only ────────────────────────────────────────────────────
revoke all on public.evtol_designs, public.evtol_reports, public.evtol_notifs,
              public.evtol_user_branding, public.evtol_ai_chat from anon;
create policy designs_own on public.evtol_designs for all to authenticated
  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));
create policy reports_own on public.evtol_reports for all to authenticated
  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));
create policy notifs_own on public.evtol_notifs for all to authenticated
  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));
create policy branding_own on public.evtol_user_branding for all to authenticated
  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));
create policy ai_chat_own on public.evtol_ai_chat for all to authenticated
  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));

-- ── shared designs: public read, owner writes, views through bump_view ─
revoke insert, update, delete on public.evtol_public_designs from anon;
create policy public_designs_read on public.evtol_public_designs for select to anon, authenticated
  using (is_public = true);
create policy public_designs_read_own on public.evtol_public_designs for select to authenticated
  using (user_id = (select public.app_uid()));
create policy public_designs_add on public.evtol_public_designs for insert to authenticated
  with check (user_id = (select public.app_uid()));
create policy public_designs_edit on public.evtol_public_designs for update to authenticated
  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));
create policy public_designs_remove on public.evtol_public_designs for delete to authenticated
  using (user_id = (select public.app_uid()));

-- ── leaderboard: public read, owner writes ────────────────────────────
revoke insert, update, delete on public.evtol_leaderboard from anon;
create policy leaderboard_read on public.evtol_leaderboard for select to anon, authenticated
  using (true);
create policy leaderboard_add on public.evtol_leaderboard for insert to authenticated
  with check (user_id = (select public.app_uid()));
create policy leaderboard_edit on public.evtol_leaderboard for update to authenticated
  using (user_id = (select public.app_uid())) with check (user_id = (select public.app_uid()));
create policy leaderboard_remove on public.evtol_leaderboard for delete to authenticated
  using (user_id = (select public.app_uid()));

-- ── community gallery: public read, the publisher writes ──────────────
revoke insert, update, delete on public.community_gallery from anon;
create policy gallery_read on public.community_gallery for select to anon, authenticated
  using (true);
create policy gallery_add on public.community_gallery for insert to authenticated
  with check (owner_id = (select public.app_uid()));
create policy gallery_edit on public.community_gallery for update to authenticated
  using (owner_id = (select public.app_uid())) with check (owner_id = (select public.app_uid()));
create policy gallery_remove on public.community_gallery for delete to authenticated
  using (owner_id = (select public.app_uid()));

-- ── collaboration: the host and the session's members ─────────────────
revoke all on public.evtol_collab_sessions, public.evtol_collab_requests,
              public.evtol_collab_members, public.evtol_webrtc_signals from anon;

create policy collab_sessions_read on public.evtol_collab_sessions for select to authenticated
  using (host_id = (select public.app_uid()) or public.collab_role(session_id) is not null);
create policy collab_sessions_add on public.evtol_collab_sessions for insert to authenticated
  with check (host_id = (select public.app_uid()));
create policy collab_sessions_edit on public.evtol_collab_sessions for update to authenticated
  using (host_id = (select public.app_uid()) or public.collab_role(session_id) = 'editor')
  with check (host_id = (select public.app_uid()) or public.collab_role(session_id) = 'editor');
create policy collab_sessions_remove on public.evtol_collab_sessions for delete to authenticated
  using (host_id = (select public.app_uid()));

create policy collab_requests_read on public.evtol_collab_requests for select to authenticated
  using (user_id = (select public.app_uid()) or public.collab_is_host(session_id));
create policy collab_requests_add on public.evtol_collab_requests for insert to authenticated
  with check (user_id = (select public.app_uid()) and status = 'pending');
create policy collab_requests_answer on public.evtol_collab_requests for update to authenticated
  using (public.collab_is_host(session_id)) with check (public.collab_is_host(session_id));
create policy collab_requests_remove on public.evtol_collab_requests for delete to authenticated
  using (user_id = (select public.app_uid()) or public.collab_is_host(session_id));

create policy collab_members_read on public.evtol_collab_members for select to authenticated
  using (user_id = (select public.app_uid()) or public.collab_is_host(session_id)
         or public.collab_role(session_id) is not null);
create policy collab_members_add on public.evtol_collab_members for insert to authenticated
  with check (public.collab_is_host(session_id));
create policy collab_members_edit on public.evtol_collab_members for update to authenticated
  using (public.collab_is_host(session_id)) with check (public.collab_is_host(session_id));
create policy collab_members_remove on public.evtol_collab_members for delete to authenticated
  using (public.collab_is_host(session_id) or user_id = (select public.app_uid()));

create policy signals_read on public.evtol_webrtc_signals for select to authenticated
  using (public.collab_is_host(session_id) or public.collab_role(session_id) is not null);
create policy signals_send on public.evtol_webrtc_signals for insert to authenticated
  with check (from_user = (select public.app_uid())
              and (public.collab_is_host(session_id) or public.collab_role(session_id) is not null));

commit;
