-- LAST LOCAL — PostgreSQL / Supabase Database Migration Schema
-- Enforces strict separation between public room state and private player secrets via RLS.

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
  total_score integer not null default 0,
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

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  room_id uuid not null references public.rooms(id) on delete cascade,
  route_id text not null,
  match_status text not null default 'active' check (match_status in ('active', 'completed', 'aborted')),
  current_phase text not null default 'boarding' check (current_phase in ('boarding', 'journey', 'station_stop', 'investigation', 'final_destination')),
  current_station text not null,
  match_started_at timestamptz not null default now(),
  match_ended_at timestamptz,
  created_at timestamptz not null default now()
);

-- Strictly isolated table: players may ONLY read their own row.
create table if not exists public.player_private_data (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  secret_role text not null,
  private_destination text not null,
  secret_objective jsonb not null,
  private_clues jsonb not null default '[]'::jsonb,
  private_ticket_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, player_id)
);

create table if not exists public.game_events (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  event_type text not null,
  public_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.player_actions (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  action_type text not null,
  action_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.match_results (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  player_id uuid not null references public.profiles(id) on delete cascade,
  score integer not null default 0,
  objectives_completed boolean not null default false,
  result_data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (match_id, player_id)
);

-- Indexes for fast lookups
create index if not exists idx_rooms_code on public.rooms(room_code);
create index if not exists idx_rooms_public_status on public.rooms(is_private, room_status);
create index if not exists idx_room_players_room on public.room_players(room_id);
create index if not exists idx_matches_room on public.matches(room_id);
create index if not exists idx_game_events_match on public.game_events(match_id, created_at desc);
create index if not exists idx_player_actions_match on public.player_actions(match_id, created_at desc);
create index if not exists idx_match_results_score on public.match_results(score desc);

-- Row Level Security
alter table public.profiles enable row level security;
alter table public.rooms enable row level security;
alter table public.room_players enable row level security;
alter table public.matches enable row level security;
alter table public.player_private_data enable row level security;
alter table public.game_events enable row level security;
alter table public.player_actions enable row level security;
alter table public.match_results enable row level security;

-- Public profile reads, owner-only updates
create policy "Profiles are viewable publicly" on public.profiles
  for select using (true);

create policy "Users update own profile" on public.profiles
  for update using (auth.uid() = auth_user_id);

-- Public rooms visible; private rooms visible only to members
create policy "Public or joined rooms viewable" on public.rooms
  for select using (
    not is_private
    or host_id in (select id from public.profiles where auth_user_id = auth.uid())
    or exists (
      select 1 from public.room_players rp
      join public.profiles p on p.id = rp.player_id
      where rp.room_id = rooms.id and p.auth_user_id = auth.uid()
    )
  );

-- CRITICAL: Only the owning player may read their secret role/destination/clues.
create policy "Only owner reads private match data" on public.player_private_data
  for select using (
    player_id in (select id from public.profiles where auth_user_id = auth.uid())
  );

-- Public match events & results readable by authenticated/anonymous viewers
create policy "Match public events readable" on public.game_events
  for select using (true);

create policy "Match results readable" on public.match_results
  for select using (true);
