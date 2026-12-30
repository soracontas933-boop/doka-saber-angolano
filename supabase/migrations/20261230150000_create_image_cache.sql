create table if not exists public.image_cache (
  id uuid primary key default gen_random_uuid(),
  query_normalized text not null unique,
  results jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '30 days')
);

create index if not exists image_cache_expires_at_idx on public.image_cache (expires_at);

alter table public.image_cache enable row level security;

create policy "Authenticated users can read image cache"
  on public.image_cache for select
  to authenticated
  using (true);

revoke insert, update, delete on public.image_cache from anon, authenticated;
