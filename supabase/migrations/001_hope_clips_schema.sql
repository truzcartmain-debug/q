-- Hope Clips — Supabase Postgres Schema & Row Level Security (RLS)
-- NOTE: Durable video/media binaries belong in Object Storage (Supabase Storage
-- or an S3-compatible bucket via S3_* env vars), NOT inside Postgres rows.

create extension if not exists "pgcrypto";

-- Helper trigger for updated_at timestamps
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- 1. User Profiles (mirrors auth.users)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  display_name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

drop policy if exists "profiles_select_own" on public.profiles;
create policy "profiles_select_own"
  on public.profiles for select
  using (auth.uid() = id);

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles for insert
  with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- 2. Projects Metadata (video binaries live in Object Storage via storage_key)
create table if not exists public.projects (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  original_name text,
  duration_sec double precision not null default 0,
  width integer not null default 0,
  height integer not null default 0,
  video_mode text not null default 'standard',
  storage_key text,
  analysis_settings jsonb not null default '{}'::jsonb,
  clips jsonb not null default '[]'::jsonb,
  transcript jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_projects_user_updated on public.projects(user_id, updated_at desc);

drop trigger if exists trg_projects_updated_at on public.projects;
create trigger trg_projects_updated_at
  before update on public.projects
  for each row execute function public.set_updated_at();

alter table public.projects enable row level security;

drop policy if exists "projects_select_own" on public.projects;
create policy "projects_select_own"
  on public.projects for select
  using (auth.uid() = user_id);

drop policy if exists "projects_insert_own" on public.projects;
create policy "projects_insert_own"
  on public.projects for insert
  with check (auth.uid() = user_id);

drop policy if exists "projects_update_own" on public.projects;
create policy "projects_update_own"
  on public.projects for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "projects_delete_own" on public.projects;
create policy "projects_delete_own"
  on public.projects for delete
  using (auth.uid() = user_id);

-- 3. User Clipping Settings & Saved Preferences
create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  settings jsonb not null default '{}'::jsonb,
  auto_analyze boolean not null default false,
  selected_upload_preset_id text not null default '',
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_user_settings_updated_at on public.user_settings;
create trigger trg_user_settings_updated_at
  before update on public.user_settings
  for each row execute function public.set_updated_at();

alter table public.user_settings enable row level security;

drop policy if exists "user_settings_all_own" on public.user_settings;
create policy "user_settings_all_own"
  on public.user_settings for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. User Templates (private to owner; public read when visibility = 'public')
create table if not exists public.user_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  description text not null default '',
  category text not null default 'custom',
  aspect_ratio text not null default '9:16',
  video_mode text not null default 'standard',
  visibility text not null default 'private' check (visibility in ('private', 'public')),
  settings jsonb not null default '{}'::jsonb,
  preview_summary jsonb not null default '[]'::jsonb,
  downloads integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_user_templates_user on public.user_templates(user_id, updated_at desc);
create index if not exists idx_user_templates_public on public.user_templates(visibility, updated_at desc)
  where visibility = 'public';

drop trigger if exists trg_user_templates_updated_at on public.user_templates;
create trigger trg_user_templates_updated_at
  before update on public.user_templates
  for each row execute function public.set_updated_at();

alter table public.user_templates enable row level security;

drop policy if exists "user_templates_select_own_or_public" on public.user_templates;
create policy "user_templates_select_own_or_public"
  on public.user_templates for select
  using (auth.uid() = user_id or visibility = 'public');

drop policy if exists "user_templates_insert_own" on public.user_templates;
create policy "user_templates_insert_own"
  on public.user_templates for insert
  with check (auth.uid() = user_id);

drop policy if exists "user_templates_update_own" on public.user_templates;
create policy "user_templates_update_own"
  on public.user_templates for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user_templates_delete_own" on public.user_templates;
create policy "user_templates_delete_own"
  on public.user_templates for delete
  using (auth.uid() = user_id);

-- 5. AI Routing Preferences (mode, preferred model, custom options)
create table if not exists public.ai_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  ai_mode text not null default 'normal',
  ai_model text not null default 'auto',
  preferences jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_ai_preferences_updated_at on public.ai_preferences;
create trigger trg_ai_preferences_updated_at
  before update on public.ai_preferences
  for each row execute function public.set_updated_at();

alter table public.ai_preferences enable row level security;

drop policy if exists "ai_preferences_all_own" on public.ai_preferences;
create policy "ai_preferences_all_own"
  on public.ai_preferences for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
