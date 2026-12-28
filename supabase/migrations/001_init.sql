-- Friendslop Time! — Mode-agnostic schema for real-time multiplayer co-op picking
-- Designed so future modes (e.g. 'movie') work without schema rewrites.

create table if not exists public.catalog_items (
  id text primary key,
  mode text not null default 'game' check (mode in ('game', 'movie')),
  external_id text not null,
  title text not null,
  short_description text not null default '',
  release_date date null,
  release_date_label text not null default 'Unknown',
  price_display text not null default 'Unknown',
  is_free boolean not null default false,
  rating numeric(3, 1) null check (rating is null or (rating >= 0.0 and rating <= 10.0)),
  tags text[] not null default '{}',
  header_image text not null default '',
  screenshots jsonb not null default '[]'::jsonb,
  trailers jsonb not null default '[]'::jsonb,
  store_url text not null default '',
  popularity_score integer not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists idx_catalog_items_mode on public.catalog_items (mode);
create index if not exists idx_catalog_items_popularity on public.catalog_items (mode, popularity_score desc);

create table if not exists public.lobbies (
  code text primary key check (code ~ '^[A-Z]{4}$'),
  mode text not null default 'game' check (mode in ('game', 'movie')),
  status text not null default 'open' check (status in ('open', 'vibe_check', 'locked', 'closed')),
  current_item_id text null,
  vibe_check_item_ids text[] not null default '{}',
  seen_item_ids text[] not null default '{}',
  filters jsonb not null default '{"tags": [], "freeOnly": false, "minRating": 0}'::jsonb,
  round_number integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lobby_votes (
  id bigserial primary key,
  lobby_code text not null references public.lobbies (code) on delete cascade,
  item_id text not null,
  player_id text not null,
  player_name text not null,
  vote text not null check (vote in ('like', 'played', 'dislike')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lobby_code, item_id, player_id)
);

create index if not exists idx_lobby_votes_lobby on public.lobby_votes (lobby_code);
create index if not exists idx_lobby_votes_lobby_item on public.lobby_votes (lobby_code, item_id);

-- Automatic updated_at trigger
create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_lobbies_updated_at on public.lobbies;
create trigger trg_lobbies_updated_at
  before update on public.lobbies
  for each row execute function public.set_updated_at();

drop trigger if exists trg_lobby_votes_updated_at on public.lobby_votes;
create trigger trg_lobby_votes_updated_at
  before update on public.lobby_votes
  for each row execute function public.set_updated_at();

-- Row Level Security (no-login ephemeral lobbies; anyone with the 4-letter code can participate)
alter table public.catalog_items enable row level security;
alter table public.lobbies enable row level security;
alter table public.lobby_votes enable row level security;

drop policy if exists "Catalog items are publicly readable" on public.catalog_items;
create policy "Catalog items are publicly readable"
  on public.catalog_items for select
  using (true);

drop policy if exists "Lobbies are publicly readable" on public.lobbies;
create policy "Lobbies are publicly readable"
  on public.lobbies for select
  using (true);

drop policy if exists "Anyone can create lobbies" on public.lobbies;
create policy "Anyone can create lobbies"
  on public.lobbies for insert
  with check (true);

drop policy if exists "Anyone can update open lobbies" on public.lobbies;
create policy "Anyone can update open lobbies"
  on public.lobbies for update
  using (true)
  with check (true);

drop policy if exists "Votes are publicly readable" on public.lobby_votes;
create policy "Votes are publicly readable"
  on public.lobby_votes for select
  using (true);

drop policy if exists "Anyone can insert votes" on public.lobby_votes;
create policy "Anyone can insert votes"
  on public.lobby_votes for insert
  with check (true);

drop policy if exists "Anyone can update votes" on public.lobby_votes;
create policy "Anyone can update votes"
  on public.lobby_votes for update
  using (true)
  with check (true);

drop policy if exists "Anyone can delete votes" on public.lobby_votes;
create policy "Anyone can delete votes"
  on public.lobby_votes for delete
  using (true);

-- Enable Supabase Realtime for live lobby and vote updates
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lobbies'
  ) then
    alter publication supabase_realtime add table public.lobbies;
  end if;
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'lobby_votes'
  ) then
    alter publication supabase_realtime add table public.lobby_votes;
  end if;
end;
$$;

-- Explicit grants for Supabase roles
grant usage on schema public to anon, authenticated, service_role;
grant select on public.catalog_items to anon, authenticated;
grant all on public.catalog_items to service_role;
grant select, insert, update on public.lobbies to anon, authenticated;
grant all on public.lobbies to service_role;
grant select, insert, update, delete on public.lobby_votes to anon, authenticated;
grant all on public.lobby_votes to service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
