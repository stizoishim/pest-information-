-- CropCare AI (AI Pest Information Assistant) — Phase 6.1 Migration
-- Persistent conversations and messages schema for Supabase PostgreSQL.
-- Run this script in your Supabase Dashboard -> SQL Editor.

create extension if not exists pgcrypto;

create table if not exists public.conversations (
    id uuid primary key default gen_random_uuid(),
    client_id text not null,
    title text not null default 'New Pest Inquiry',
    language text not null default 'English (India)',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create table if not exists public.messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.conversations(id) on delete cascade,
    role text not null check (role in ('user', 'assistant')),
    content text not null,
    model text,
    provider text,
    structured_analysis jsonb,
    image_filename text,
    created_at timestamptz not null default now()
);

-- Indexes for fast per-client conversation listing and chronological message loading
create index if not exists idx_conversations_client_updated
    on public.conversations (client_id, updated_at desc);

create index if not exists idx_messages_conversation_created
    on public.messages (conversation_id, created_at asc);

-- Keep conversation updated_at fresh automatically whenever updated
create or replace function public.set_conversation_updated_at()
returns trigger
language plpgsql
as $$
begin
    new.updated_at = now();
    return new;
end;
$$;

drop trigger if exists trg_conversations_updated_at on public.conversations;
create trigger trg_conversations_updated_at
before update on public.conversations
for each row
execute function public.set_conversation_updated_at();

-- Enable Row-Level Security so unauthenticated anon keys cannot read/write rows directly.
-- The FastAPI backend accesses these tables with SUPABASE_SERVICE_ROLE_KEY after verifying
-- the signed anonymous client token.
alter table public.conversations enable row level security;
alter table public.messages enable row level security;

-- Grant explicit table privileges to Supabase service_role (and restrict anon/authenticated)
revoke all on table public.conversations from anon, authenticated;
revoke all on table public.messages from anon, authenticated;

grant usage on schema public to service_role;
grant all privileges on table public.conversations to service_role;
grant all privileges on table public.messages to service_role;
