-- CropCare AI 3.0 — Phase 3 Migration: Expert Management & Account-Scoped Consultations
-- Additive migration preserving all existing conversations, messages, and profiles.
-- Review and run in Supabase Dashboard -> SQL Editor.
-- Note: Zero fake expert rows are inserted; verified experts are onboarded explicitly.

-- 1. Expert management foundation table
create table if not exists public.experts (
    id uuid primary key default gen_random_uuid(),
    user_id uuid unique references auth.users(id) on delete set null,
    full_name text not null check (char_length(trim(full_name)) between 2 and 120),
    title text not null check (char_length(trim(title)) between 2 and 120),
    organization text not null check (char_length(trim(organization)) between 2 and 160),
    specialization text not null check (char_length(trim(specialization)) between 2 and 160),
    regions jsonb not null default '[]'::jsonb,
    languages jsonb not null default '["English (India)"]'::jsonb,
    verification_status text not null default 'pending'
        check (verification_status in ('pending', 'verified', 'suspended')),
    verified_at timestamptz,
    is_active boolean not null default true,
    bio text,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 2. Account-scoped consultation requests table
create table if not exists public.consultation_requests (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references auth.users(id) on delete cascade,
    conversation_id uuid references public.conversations(id) on delete set null,
    assigned_expert_id uuid references public.experts(id) on delete set null,
    crop text not null check (char_length(trim(crop)) between 2 and 80),
    pest_or_problem text not null check (char_length(trim(pest_or_problem)) between 3 and 160),
    description text not null check (char_length(trim(description)) between 10 and 2500),
    location text not null check (char_length(trim(location)) between 2 and 160),
    urgency text not null default 'normal'
        check (urgency in ('low', 'normal', 'high', 'urgent')),
    image_reference text,
    image_mime_type text
        check (image_mime_type is null or image_mime_type in ('image/jpeg', 'image/png', 'image/webp')),
    image_size_bytes integer
        check (image_size_bytes is null or (image_size_bytes > 0 and image_size_bytes <= 15728640)),
    status text not null default 'submitted'
        check (status in ('submitted', 'under_review', 'answered', 'closed', 'cancelled')),
    status_note text,
    cancelled_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- 3. Consultation responses table (for future verified expert / grower thread entries)
create table if not exists public.consultation_responses (
    id uuid primary key default gen_random_uuid(),
    consultation_id uuid not null references public.consultation_requests(id) on delete cascade,
    expert_id uuid references public.experts(id) on delete set null,
    author_user_id uuid references auth.users(id) on delete set null,
    responder_role text not null default 'expert'
        check (responder_role in ('expert', 'grower', 'system')),
    message text not null check (char_length(trim(message)) between 2 and 4000),
    is_official_guidance boolean not null default false,
    created_at timestamptz not null default now()
);

-- 4. Indexes for efficient user history, expert lookup, and chronological responses
create index if not exists idx_experts_verified_active
    on public.experts (verification_status, is_active, created_at desc);

create index if not exists idx_consultations_user_created
    on public.consultation_requests (user_id, created_at desc);

create index if not exists idx_consultations_status_created
    on public.consultation_requests (status, created_at desc);

create index if not exists idx_consultation_responses_req_created
    on public.consultation_responses (consultation_id, created_at asc);

-- 5. Keep updated_at current safely
create or replace function public.set_consultation_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_experts_updated_at on public.experts;
create trigger trg_experts_updated_at
before update on public.experts
for each row
execute function public.set_consultation_updated_at();

drop trigger if exists trg_consultation_requests_updated_at on public.consultation_requests;
create trigger trg_consultation_requests_updated_at
before update on public.consultation_requests
for each row
execute function public.set_consultation_updated_at();

-- 6. Enable Row-Level Security & explicit policies (defense in depth)
alter table public.experts enable row level security;
alter table public.consultation_requests enable row level security;
alter table public.consultation_responses enable row level security;

drop policy if exists "experts_select_verified" on public.experts;
create policy "experts_select_verified"
    on public.experts for select
    to authenticated
    using (
        (verification_status = 'verified' and is_active = true)
        or auth.uid() = user_id
    );

drop policy if exists "consultations_select_own" on public.consultation_requests;
create policy "consultations_select_own"
    on public.consultation_requests for select
    to authenticated
    using (auth.uid() = user_id);

drop policy if exists "consultations_insert_own" on public.consultation_requests;
create policy "consultations_insert_own"
    on public.consultation_requests for insert
    to authenticated
    with check (auth.uid() = user_id);

drop policy if exists "consultations_update_own" on public.consultation_requests;
create policy "consultations_update_own"
    on public.consultation_requests for update
    to authenticated
    using (auth.uid() = user_id)
    with check (auth.uid() = user_id);

drop policy if exists "consultation_responses_select_own" on public.consultation_responses;
create policy "consultation_responses_select_own"
    on public.consultation_responses for select
    to authenticated
    using (
        exists (
            select 1
            from public.consultation_requests cr
            where cr.id = consultation_responses.consultation_id
              and cr.user_id = auth.uid()
        )
    );

-- 7. Revoke direct browser PostgREST access; FastAPI backend uses service_role after JWT verification
revoke all on table public.experts from anon, authenticated;
revoke all on table public.consultation_requests from anon, authenticated;
revoke all on table public.consultation_responses from anon, authenticated;

grant usage on schema public to service_role;
grant all privileges on table public.experts to service_role;
grant all privileges on table public.consultation_requests to service_role;
grant all privileges on table public.consultation_responses to service_role;

-- ROLLBACK PROCEDURE (DO NOT run automatically; check consultation rows first):
-- drop policy if exists "consultation_responses_select_own" on public.consultation_responses;
-- drop policy if exists "consultations_update_own" on public.consultation_requests;
-- drop policy if exists "consultations_insert_own" on public.consultation_requests;
-- drop policy if exists "consultations_select_own" on public.consultation_requests;
-- drop policy if exists "experts_select_verified" on public.experts;
-- revoke all on table public.consultation_responses from anon, authenticated, service_role;
-- revoke all on table public.consultation_requests from anon, authenticated, service_role;
-- revoke all on table public.experts from anon, authenticated, service_role;
-- drop trigger if exists trg_consultation_requests_updated_at on public.consultation_requests;
-- drop trigger if exists trg_experts_updated_at on public.experts;
-- drop function if exists public.set_consultation_updated_at();
-- drop table if exists public.consultation_responses;
-- drop table if exists public.consultation_requests;
-- drop table if exists public.experts;
