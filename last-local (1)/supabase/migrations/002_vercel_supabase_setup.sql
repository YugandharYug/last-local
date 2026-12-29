-- LAST LOCAL — Vercel + Supabase Direct Setup Script
-- Paste this into your Supabase Dashboard -> SQL Editor -> Run.
-- Safe to run on a fresh project or after 001_initial_schema.sql.

create extension if not exists "pgcrypto";

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  nickname text not null check (char_length(nickname) between 2 and 24),
  avatar text not null default 'chai',
  outfit text not null default 'raincoat',
  is_guest boolean not null default true,
  matches_played integer not null default 0,
  wins integer not null default 0,
  losses integer not null default 0,
  total_score integer not null default 0,
  destinations_reached integer not null default 0,
  objectives_completed integer not null default 0,
  accurate_accusations integer not null default 0,
  false_accusations integer not null default 0,
  favorite_role text,
  achievements jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.rooms (
  id uuid primary key default gen_random_uuid(),
  room_code text not null unique check (char_length(room_code) = 6),
  room_name text not null check (char_length(room_name) between 2 and 40),
  host_id uuid not null references public.profiles(id) on delete cascade,
  is_private boolean not null default false,
  room_status text not null default 'waiting' check (room_status in ('waiting', 'in_progress', 'finished', 'closed')),
  game_settings jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.room_players (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  ready_status boolean not null default false,
  connection_status text not null default 'connected' check (connection_status in ('connected', 'reconnecting', 'disconnected', 'offboarded')),
  joined_at timestamptz not null default now(),
  unique (room_id, player_id)
);

create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  match_id text not null,
  room_code text not null,
  room_name text not null,
  route_name text not null,
  mode text not null,
  player_id uuid not null references public.profiles(id) on delete cascade,
  score integer not null default 0,
  is_winner boolean not null default false,
  objectives_completed boolean not null default false,
  role_id text not null,
  headline text not null default '',
  player_count integer not null default 1,
  result_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Enable indexes
create index if not exists idx_rooms_code on public.rooms(room_code);
create index if not exists idx_rooms_public on public.rooms(is_private, room_status);
create index if not exists idx_room_players_room on public.room_players(room_id);
create index if not exists idx_match_results_score on public.match_results(score desc);
create index if not exists idx_match_results_created on public.match_results(created_at desc);

-- Add extra columns gracefully if 001_initial_schema.sql was already applied
alter table public.profiles add column if not exists losses integer not null default 0;
alter table public.profiles add column if not exists destinations_reached integer not null default 0;
alter table public.profiles add column if not exists objectives_completed integer not null default 0;
alter table public.profiles add column if not exists accurate_accusations integer not null default 0;
alter table public.profiles add column if not exists false_accusations integer not null default 0;
alter table public.profiles add column if not exists favorite_role text;
alter table public.profiles add column if not exists achievements jsonb not null default '[]'::jsonb;

-- Enable Row Level Security
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.match_results enable row level security;

-- Open guest-friendly policies for publishable-key browser play.
-- (If you later add Supabase Edge Functions + Anonymous Auth, tighten these to auth.uid() checks.)
drop policy if exists "Public profiles read" on public.profiles;
create policy "Public profiles read" on public.profiles for select using (true);

drop policy if exists "Public profiles insert" on public.profiles;
create policy "Public profiles insert" on public.profiles for insert with check (true);

drop policy if exists "Public profiles update" on public.profiles;
create policy "Public profiles update" on public.profiles for update using (true);

drop policy if exists "Public rooms read" on public.rooms;
create policy "Public rooms read" on public.rooms for select using (true);

drop policy if exists "Public rooms insert" on public.rooms;
create policy "Public rooms insert" on public.rooms for insert with check (true);

drop policy if exists "Public rooms update" on public.rooms;
create policy "Public rooms update" on public.rooms for update using (true);

drop policy if exists "Public rooms delete" on public.rooms;
create policy "Public rooms delete" on public.rooms for delete using (true);

drop policy if exists "Room players read" on public.room_players;
create policy "Room players read" on public.room_players for select using (true);

drop policy if exists "Room players insert" on public.room_players;
create policy "Room players insert" on public.room_players for insert with check (true);

drop policy if exists "Room players update" on public.room_players;
create policy "Room players update" on public.room_players for update using (true);

drop policy if exists "Room players delete" on public.room_players;
create policy "Room players delete" on public.room_players for delete using (true);

drop policy if exists "Match results read" on public.match_results;
create policy "Match results read" on public.match_results for select using (true);

drop policy if exists "Match results insert" on public.match_results;
create policy "Match results insert" on public.match_results for insert with check (true);

-- Enable Realtime replication on rooms and room_players
do $$
begin
  alter publication supabase_realtime add table public.rooms;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.room_players;
exception when duplicate_object then null;
end $$;
