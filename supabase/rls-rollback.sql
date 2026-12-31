-- =====================================================================
-- UNDO CHG-134 STEP 2: PUT BACK THE POLICIES FROM BEFORE CHG-134
-- =====================================================================
-- Use only if the CHG-134 site has to be taken back to the one before it,
-- whose database calls carry no user token. This reopens every table to
-- the public key exactly as it was on 2026-12-30 (the 23 policies below
-- were read from the live project's catalog that day), so the security
-- hole CHG-134 closed is open again while it is in force.
-- supabase/auth-schema.sql's additions are left in place: they are unused
-- by the old site and harmless to it.
-- =====================================================================
begin;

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

grant select, insert, update, delete on public.community_gallery, public.evtol_collab_members, public.evtol_collab_requests,
             public.evtol_collab_sessions, public.evtol_designs, public.evtol_leaderboard,
             public.evtol_notifs, public.evtol_public_designs, public.evtol_reports,
             public.evtol_user_branding, public.evtol_users, public.evtol_webrtc_signals
  to anon, authenticated;

create policy "public delete" on public.community_gallery as permissive for DELETE to public using (true);
create policy "public insert" on public.community_gallery as permissive for INSERT to public with check (true);
create policy "public read" on public.community_gallery as permissive for SELECT to public using (true);
create policy "public update" on public.community_gallery as permissive for UPDATE to public using (true);
create policy "public_all" on public.evtol_collab_members as permissive for ALL to public using (true) with check (true);
create policy "public_all" on public.evtol_collab_requests as permissive for ALL to public using (true) with check (true);
create policy "Anyone can create a session" on public.evtol_collab_sessions as permissive for INSERT to public with check (true);
create policy "Host can update session state" on public.evtol_collab_sessions as permissive for UPDATE to public using (true) with check (true);
create policy "Sessions are readable by everyone" on public.evtol_collab_sessions as permissive for SELECT to public using (true);
create policy "public_all" on public.evtol_collab_sessions as permissive for ALL to public using (true) with check (true);
create policy "public_all" on public.evtol_designs as permissive for ALL to public using (true) with check (true);
create policy "Anyone can submit to leaderboard" on public.evtol_leaderboard as permissive for INSERT to public with check (true);
create policy "Leaderboard is public" on public.evtol_leaderboard as permissive for SELECT to public using (true);
create policy "public_all" on public.evtol_leaderboard as permissive for ALL to public using (true) with check (true);
create policy "public_all" on public.evtol_notifs as permissive for ALL to public using (true) with check (true);
create policy "Anyone can publish a design" on public.evtol_public_designs as permissive for INSERT to public with check (true);
create policy "Anyone can update view count" on public.evtol_public_designs as permissive for UPDATE to public using (true) with check (true);
create policy "Public designs are readable by everyone" on public.evtol_public_designs as permissive for SELECT to public using ((is_public = true));
create policy "public_all" on public.evtol_public_designs as permissive for ALL to public using (true) with check (true);
create policy "public_all" on public.evtol_reports as permissive for ALL to public using (true) with check (true);
create policy "Users manage own branding" on public.evtol_user_branding as permissive for ALL to public using ((user_id = (auth.uid())::text)) with check ((user_id = (auth.uid())::text));
create policy "public_all" on public.evtol_users as permissive for ALL to public using (true) with check (true);
create policy "public_all" on public.evtol_webrtc_signals as permissive for ALL to public using (true) with check (true);

commit;
