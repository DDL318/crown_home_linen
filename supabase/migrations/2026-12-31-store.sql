-- Store book: bales, stitching jobs and stitcher payments. Run once in the
-- Supabase SQL editor. Safe to run again.
--
-- Store sign-in is by username. To give the store keeper one, pick a username
-- (say haasan), add the user under Authentication > Users with the email
-- haasan@store.crownhomelinen.com and "Auto Confirm User" ticked, then run:
--   update public.profiles set role = 'store', full_name = 'Haasan'
--   where email = 'haasan@store.crownhomelinen.com';
--
-- The 'store' role is deliberately not part of is_staff(), so it cannot read or
-- change anything else in the shop.

alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin', 'staff', 'store', 'customer'));

create or replace function public.my_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = auth.uid();
$$;

create table if not exists public.store_records (
  seq bigint generated always as identity,
  id text primary key,
  type text not null,
  doc jsonb not null,
  created_at timestamptz not null default now(),
  constraint store_records_type_matches check (doc ->> 'type' = type and doc ->> 'id' = id)
);

create index if not exists store_records_seq_idx on public.store_records (seq);

alter table public.store_records enable row level security;

-- Money records (rate, advance, payment) are for the owner only.
drop policy if exists store_records_read on public.store_records;
create policy store_records_read on public.store_records for select to authenticated
  using (
    public.my_role() = 'admin'
    or (public.my_role() in ('staff', 'store') and type not in ('rate', 'advance', 'payment'))
  );

-- Records are only ever added: there is no update or delete policy.
drop policy if exists store_records_add on public.store_records;
create policy store_records_add on public.store_records for insert to authenticated
  with check (
    public.my_role() = 'admin'
    or (public.my_role() in ('staff', 'store') and type in ('bales', 'issue', 'receive', 'short', 'reported'))
  );
