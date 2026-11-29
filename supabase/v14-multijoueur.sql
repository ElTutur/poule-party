-- v14 : parties de 2 à 8 joueurs. Ajouts seulement : p0 et p1 restent (créateur et 2e joueur), les anciennes parties continuent.
-- players : les joueurs d'une partie dans l'ordre (= numéros de joueur du moteur) ; max_players : nombre de places ;
-- seen : dernier signe de vie de chaque joueur dans le salon d'attente (file aléatoire).
alter table public.matches add column if not exists players uuid[] not null default '{}';
alter table public.matches add column if not exists max_players int not null default 2;
alter table public.matches add column if not exists seen jsonb not null default '{}'::jsonb;
do $$ begin
  alter table public.matches add constraint matches_max_players_check check (max_players between 2 and 8);
exception when duplicate_object then null; end $$;
update public.matches set players = array_remove(array[p0, p1], null) where players = '{}';
create index if not exists matches_players_gin on public.matches using gin (players);
create index if not exists matches_waiting_size on public.matches (mode, status, max_players, updated_at);

-- une vue par joueur : jusqu'à 8
alter table public.match_views drop constraint if exists match_views_player_index_check;
alter table public.match_views add constraint match_views_player_index_check check (player_index between 0 and 7);

-- chaque joueur voit les parties dont il fait partie (l'état complet reste illisible : colonnes autorisées seulement)
drop policy if exists "match: voir ses parties (sans l'état)" on public.matches;
create policy "match: voir ses parties (sans l'état)" on public.matches for select
  using (auth.uid() = any(players) or auth.uid() in (p0, p1) or public.is_admin());
grant select (mode, clock, players, max_players) on public.matches to authenticated;
