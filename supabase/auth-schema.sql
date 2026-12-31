-- =====================================================================
-- CHG-134 STEP 1 OF 2: WHAT THE SERVER SIGN-IN NEEDS (adds only)
-- =====================================================================
-- Run this first. It only ADDS: a column, two tables, and functions. The
-- site as it was before CHG-134 keeps working after it, so it can be run
-- before the new site is published. Step 2 (rls-policies.sql) closes the
-- tables and must run only once the new site is live.
--
-- Run it in the Supabase SQL editor, or:
--   supabase db query --remote=<project-ref> --yes -f supabase/auth-schema.sql
-- It can be run again safely (every statement is "if not exists" / "or replace").
-- docs/AUTH.md has the whole order.
-- =====================================================================

-- Which Supabase Auth user an account is. Filled by the auth function at
-- the account's first sign-in after CHG-134.
alter table public.evtol_users add column if not exists auth_id uuid;
create unique index if not exists evtol_users_auth_id_key on public.evtol_users (auth_id);

-- One row per sign-in step the auth function has started (see
-- supabase/functions/auth/handler.js). Only the function reads it, with the
-- secret key; the browser roles get nothing.
create table if not exists public.auth_flows (
  id            uuid primary key default gen_random_uuid(),
  ticket_hash   text not null unique,
  purpose       text not null check (purpose in ('login', 'register', 'email', 'reset')),
  email         text not null,
  profile_id    text,
  payload       jsonb,
  code_hash     text not null,
  code_sent_at  timestamptz not null,
  sends         integer not null default 0,
  attempts      integer not null default 0,
  verified_at   timestamptz,
  used_at       timestamptz,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null
);
create index if not exists auth_flows_email_created on public.auth_flows (email, created_at);
create index if not exists auth_flows_expires on public.auth_flows (expires_at);
alter table public.auth_flows enable row level security;
revoke all on public.auth_flows from anon, authenticated;

-- A wrong code is counted in one statement, so two guesses at once cannot
-- both see the old count.
create or replace function public.auth_flow_attempt(p_id uuid) returns integer
language sql volatile security definer set search_path = public as $$
  update public.auth_flows set attempts = attempts + 1 where id = p_id returning attempts
$$;
revoke all on function public.auth_flow_attempt(uuid) from public, anon, authenticated;
grant execute on function public.auth_flow_attempt(uuid) to service_role;

-- The AI assistant's chat history, one row per account. The panel has
-- read and written this table since before CHG-134, but it was never
-- created, so those calls failed and only the browser kept the history.
create table if not exists public.evtol_ai_chat (
  user_id        text primary key,
  messages_json  text,
  created_at     timestamptz not null default now(),
  updated_at     text
);
alter table public.evtol_ai_chat enable row level security;

-- Who published a gallery entry: the account id. Before CHG-134 the site
-- wrote the publisher's EMAIL into owner_token when signed in (a browser
-- token otherwise), and every visitor could read that column. Entries whose
-- token is an account's email get that account as owner_id, so their
-- publisher can still rename and delete them; then the emails are blanked.
-- Entries with a guest token have no owner_id: only the project owner can
-- remove them. Re-running changes nothing more.
alter table public.community_gallery add column if not exists owner_id text;
update public.community_gallery g
   set owner_id = u.id
  from public.evtol_users u
 where g.owner_id is null and g.owner_token like '%@%'
   and lower(g.owner_token) = lower(u.email);
update public.community_gallery set owner_token = null where owner_token like '%@%';

-- The app's own account id (evtol_users.id) for the signed-in Supabase
-- Auth user, or null. Every "own rows" rule in rls-policies.sql uses it.
create or replace function public.app_uid() returns text
language sql stable security definer set search_path = public as $$
  select id from public.evtol_users where auth_id = auth.uid() limit 1
$$;
revoke all on function public.app_uid() from public, anon;
grant execute on function public.app_uid() to authenticated, service_role;

-- Collaboration: is the signed-in account this session's host, and what
-- role does it hold in it ('viewer', 'editor' or null).
create or replace function public.collab_is_host(p_sid text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.evtol_collab_sessions
                  where session_id = p_sid and host_id = public.app_uid())
$$;
create or replace function public.collab_role(p_sid text) returns text
language sql stable security definer set search_path = public as $$
  select role from public.evtol_collab_members
   where session_id = p_sid and user_id = public.app_uid() limit 1
$$;
revoke all on function public.collab_is_host(text) from public, anon;
revoke all on function public.collab_role(text) from public, anon;
grant execute on function public.collab_is_host(text) to authenticated, service_role;
grant execute on function public.collab_role(text) to authenticated, service_role;

-- A guest checks that a session exists, and sees its host's name, before
-- asking to join; it may not read the session's design until it is let in.
create or replace function public.collab_peek(p_sid text)
returns table (session_id text, host_name text)
language sql stable security definer set search_path = public as $$
  select s.session_id, s.host_name from public.evtol_collab_sessions s where s.session_id = p_sid
$$;
revoke all on function public.collab_peek(text) from public, anon;
grant execute on function public.collab_peek(text) to authenticated, service_role;

-- Opening a shared design link counts one view. Anyone may do that, and
-- that is all they may change.
create or replace function public.bump_view(p_share_id text) returns void
language sql volatile security definer set search_path = public as $$
  update public.evtol_public_designs set view_count = coalesce(view_count, 0) + 1
   where share_id = p_share_id and is_public = true
$$;
revoke all on function public.bump_view(text) from public;
grant execute on function public.bump_view(text) to anon, authenticated, service_role;
