create table if not exists public.courses (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  description text,
  category text not null default 'Geral',
  thumbnail_url text,
  youtube_video_id text,
  youtube_url text,
  asset_url text,
  source_type text not null default 'youtube' check (source_type in ('youtube', 'admin')),
  instructor text,
  duration_seconds integer,
  language text not null default 'pt',
  is_free boolean not null default true,
  published boolean not null default true,
  featured boolean not null default false,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists courses_category_idx on public.courses(category);
create index if not exists courses_published_idx on public.courses(published, created_at desc);

alter table public.courses enable row level security;

drop policy if exists "Public can view published courses" on public.courses;
create policy "Public can view published courses" on public.courses
  for select using (published = true or public.is_admin_or_master(auth.uid()));

drop policy if exists "Admins manage courses" on public.courses;
create policy "Admins manage courses" on public.courses
  for all using (public.is_admin_or_master(auth.uid()))
  with check (public.is_admin_or_master(auth.uid()));

create or replace function public.touch_courses_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists courses_updated_at on public.courses;
create trigger courses_updated_at before update on public.courses
for each row execute function public.touch_courses_updated_at();
