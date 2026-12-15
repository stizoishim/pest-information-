-- CropCare AI 3.0 — Phase 2 Migration: User Profiles & Account-Scoped Conversations
-- Safe, additive migration preserving all existing anonymous client_id conversations.
-- Run in Supabase Dashboard -> SQL Editor AFTER reviewing rollback notes below.
-- DO NOT drop client_id; existing rows keep client_id with user_id = NULL until claimed.

-- 1. Create user profiles table linked to Supabase Auth users
create table if not exists public.profiles (
    id uuid primary key references auth.users(id) on delete cascade,
    email text,
    display_name text not null default 'CropCare Grower',
    role text not null default 'Grower / Field Scout',
    location text not null default 'Not specified',
    primary_crops jsonb not null default '["Rice", "Tomato", "Maize"]'::jsonb,
    preferred_language text not null default 'English (India)',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create or replace function public.set_profile_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row
execute function public.set_profile_updated_at();

-- 2. Add nullable user_id ownership to conversations while preserving client_id
alter table public.conversations
    add column if not exists user_id uuid references auth.users(id) on delete cascade;

alter table public.conversations
    alter column client_id drop not null;

do $$
begin
    if not exists (
        select 1
        from pg_constraint
        where conname = 'chk_conversations_owner'
          and conrelid = 'public.conversations'::regclass
    ) then
        alter table public.conversations
            add constraint chk_conversations_owner
            check (user_id is not null or client_id is not null);
    end if;
end $$;

create index if not exists idx_conversations_user_updated
    on public.conversations (user_id, updated_at desc);

create index if not exists idx_conversations_unclaimed_client
    on public.conversations (client_id)
    where user_id is null;

-- 3. Enable Row-Level Security & explicit user-scoped policies
alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
    on public.profiles for select
    to authenticated
    using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
    on public.profiles for insert
    to authenticated
    with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
    on public.profiles for update
    to authenticated
    using (auth.uid() = id)
    with check (auth.uid() = id);

drop policy if exists "conversations_select_own" on public.conversations;
create policy "conversations_select_own"
    on public.conversations for select
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists "conversations_insert_own" on public.conversations;
create policy "conversations_insert_own"
    on public.conversations for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "conversations_update_own" on public.conversations;
create policy "conversations_update_own"
    on public.conversations for update
    to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "conversations_delete_own" on public.conversations;
create policy "conversations_delete_own"
    on public.conversations for delete
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists "messages_select_own" on public.messages;
create policy "messages_select_own"
    on public.messages for select
    to authenticated
    using (
        exists (
            select 1
            from public.conversations c
            where c.id = messages.conversation_id
              and c.user_id = auth.uid()
        )
    );

drop policy if exists "messages_insert_own" on public.messages;
create policy "messages_insert_own"
    on public.messages for insert
    to authenticated
    with check (
        exists (
            select 1
            from public.conversations c
            where c.id = messages.conversation_id
              and c.user_id = auth.uid()
        )
    );

drop policy if exists "messages_delete_own" on public.messages;
create policy "messages_delete_own"
    on public.messages for delete
    to authenticated
    using (
        exists (
            select 1
            from public.conversations c
            where c.id = messages.conversation_id
              and c.user_id = auth.uid()
        )
    );

-- 4. Table privileges: revoke direct client access (anon & authenticated);
--    FastAPI service_role handles all application DB reads/writes while RLS policies
--    above remain enabled as defense in depth.
revoke all on table public.profiles from anon, authenticated;
revoke all on table public.conversations from anon, authenticated;
revoke all on table public.messages from anon, authenticated;

grant usage on schema public to service_role;
grant all privileges on table public.profiles to service_role;
grant all privileges on table public.conversations to service_role;
grant all privileges on table public.messages to service_role;

-- ROLLBACK PROCEDURE (DO NOT run automatically; review backups & user rows first):
-- 1. Handle conversations created exclusively by signed-in accounts (where client_id IS NULL):
--    Either backfill an archival client_id so rows are preserved before restoring NOT NULL, OR delete user-only rows explicitly:
--      -- Option A (preserve archival data before restoring client_id NOT NULL):
--      -- update public.conversations set client_id = 'legacy_user_' || user_id::text where client_id is null and user_id is not null;
--      -- Option B (only if intentionally discarding post-Phase-2 account-only chats):
--      -- delete from public.conversations where client_id is null;
-- 2. Revoke any remaining privileges and drop Phase 2 policies, constraints, indexes, trigger, function, and columns/tables:
--      revoke all on table public.profiles from anon, authenticated, service_role;
--      revoke all on table public.conversations from authenticated;
--      revoke all on table public.messages from authenticated;
--      drop policy if exists "messages_delete_own" on public.messages;
--      drop policy if exists "messages_insert_own" on public.messages;
--      drop policy if exists "messages_select_own" on public.messages;
--      drop policy if exists "conversations_delete_own" on public.conversations;
--      drop policy if exists "conversations_update_own" on public.conversations;
--      drop policy if exists "conversations_insert_own" on public.conversations;
--      drop policy if exists "conversations_select_own" on public.conversations;
--      drop policy if exists "profiles_update_own" on public.profiles;
--      drop policy if exists "profiles_insert_own" on public.profiles;
--      drop policy if exists "profiles_select_own" on public.profiles;
--      alter table public.conversations drop constraint if exists chk_conversations_owner;
--      drop index if exists idx_conversations_unclaimed_client;
--      drop index if exists idx_conversations_user_updated;
--      alter table public.conversations drop column if exists user_id;
--      -- After ensuring zero rows have client_id IS NULL (see Step 1 above):
--      -- alter table public.conversations alter column client_id set not null;
--      drop trigger if exists trg_profiles_updated_at on public.profiles;
--      drop function if exists public.set_profile_updated_at();
--      drop table if exists public.profiles;
