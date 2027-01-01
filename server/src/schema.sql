-- Player accounts. Runs every time the server starts, so every statement must be
-- safe to repeat. Plain Postgres: nothing here depends on Supabase.

create table if not exists players (
  id            uuid primary key,           -- our own id, independent of the sign-in provider
  auth_provider text not null,
  auth_subject  text not null,              -- the provider's id for this person
  name          text not null,
  coins         integer not null default 0 check (coins >= 0),
  games_played  integer not null default 0,
  games_won     integer not null default 0,
  created_at    timestamptz not null default now(),
  unique (auth_provider, auth_subject)
);

-- Which version of the video rules they accepted as an adult, and when. 0 = never
alter table players add column if not exists video_rules integer not null default 0;
alter table players add column if not exists video_agreed_at timestamptz;

-- One row per player per finished game: a history, and the guard against paying twice
create table if not exists game_results (
  game_id    uuid not null,
  player_id  uuid not null references players (id) on delete cascade,
  won        boolean not null,
  coins      integer not null,
  mode       text not null,
  created_at timestamptz not null default now(),
  primary key (game_id, player_id)
);
create index if not exists game_results_player_day on game_results (player_id, created_at);

-- Supabase exposes tables in this schema through a public API. With row level
-- security on and no policies, only this server can read or write them.
alter table players enable row level security;
alter table game_results enable row level security;
