-- WhatsApp hotline: conversations, messages, and the private bucket for
-- payment slips and photos customers send. Run once in the Supabase SQL
-- editor. Safe to run again.
--
-- The webhook writes with the service role key (SUPABASE_SERVICE_ROLE_KEY),
-- which skips row-level security. Signed-in staff can read and write too.

create table if not exists public.wa_conversations (
  -- The customer's WhatsApp number, digits only, with the country code.
  id text primary key,
  attention boolean not null default false,
  last_message_at timestamptz not null default now(),
  doc jsonb not null
);

create table if not exists public.wa_messages (
  -- WhatsApp's own message id, so a webhook Meta retries is stored once.
  id text primary key,
  conversation_id text not null references public.wa_conversations (id) on delete cascade,
  created_at timestamptz not null default now(),
  doc jsonb not null
);

create index if not exists wa_conversations_recent_idx on public.wa_conversations (last_message_at desc);
create index if not exists wa_messages_thread_idx on public.wa_messages (conversation_id, created_at desc);

alter table public.wa_conversations enable row level security;
alter table public.wa_messages enable row level security;

drop policy if exists wa_conversations_staff on public.wa_conversations;
create policy wa_conversations_staff on public.wa_conversations
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

drop policy if exists wa_messages_staff on public.wa_messages;
create policy wa_messages_staff on public.wa_messages
  for all to authenticated using (public.is_staff()) with check (public.is_staff());

-- Slips carry bank details, so this bucket is private. The house book shows
-- them through /api/admin/whatsapp/media, which checks the sign-in first.
insert into storage.buckets (id, name, public)
values ('whatsapp', 'whatsapp', false)
on conflict (id) do update set public = false;

drop policy if exists whatsapp_staff_read on storage.objects;
create policy whatsapp_staff_read on storage.objects
  for select to authenticated using (bucket_id = 'whatsapp' and public.is_staff());
