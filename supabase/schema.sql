-- =====================================================================
-- Poule Party : base de données Supabase (comptes, cartes, collections, règles, parties)
-- À coller UNE fois dans Supabase > SQL Editor > New query > Run.
-- Relançable sans danger (create if not exists / drop policy if exists).
-- =====================================================================

-- ---------- profils des joueurs ----------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (char_length(username) between 3 and 20),
  role text not null default 'player' check (role in ('player', 'admin')),
  suspended boolean not null default false,
  created_at timestamptz not null default now()
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'admin' and not suspended);
$$;

create or replace function public.is_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and not suspended);
$$;

-- crée le profil à l'inscription (le pseudo vient du formulaire)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; candidate text; n int := 0;
begin
  base := coalesce(nullif(trim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1));
  base := left(regexp_replace(base, '[^A-Za-z0-9_\-]', '', 'g'), 16);
  if char_length(base) < 3 then base := 'joueur'; end if;
  candidate := base;
  while exists (select 1 from public.profiles where lower(username) = lower(candidate)) loop
    n := n + 1; candidate := base || n::text;
  end loop;
  insert into public.profiles (id, username) values (new.id, candidate);
  return new;
end $$;
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();

-- un joueur ne peut pas se donner le rôle admin ni lever sa suspension
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role; new.suspended := old.suspended; new.id := old.id;
  end if;
  return new;
end $$;
drop trigger if exists guard_profile_update on public.profiles;
create trigger guard_profile_update before update on public.profiles for each row execute function public.guard_profile();

alter table public.profiles enable row level security;
drop policy if exists "profil: voir le sien ou tout si admin" on public.profiles;
create policy "profil: voir le sien ou tout si admin" on public.profiles for select using (id = auth.uid() or public.is_admin());
drop policy if exists "profil: modifier le sien ou tout si admin" on public.profiles;
create policy "profil: modifier le sien ou tout si admin" on public.profiles for update using (id = auth.uid() or public.is_admin());

-- ---------- cartes, collections, règles ----------
create table if not exists public.cards (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name text not null,
  kind text not null check (kind in ('egg','chick','hen','infiltre','factory','instant','ble')),
  gold boolean not null default false,
  text text not null default '',
  value int,                         -- usine : nuggets par cuisson ; instant : nuggets gagnés
  on_play int,                       -- nuggets gagnés à la pose (Poussin Cuistot)
  spy boolean not null default false,
  epic boolean not null default false,
  image text,                        -- chemin 'assets/cards/x.png' ou URL du stockage
  suspended boolean not null default false,   -- carte retirée du jeu pour l'équilibrage
  created_at timestamptz not null default now()
);
create table if not exists public.collections (
  id text primary key check (id ~ '^[a-z0-9_]+$'),
  name text not null,
  description text not null default '',
  is_base boolean not null default false,     -- le jeu de base (un seul)
  released boolean not null default false,    -- booster visible des joueurs
  cards_per_pack int not null default 5,
  created_at timestamptz not null default now()
);
create unique index if not exists one_base_collection on public.collections (is_base) where is_base;
create table if not exists public.collection_cards (
  collection_id text references public.collections(id) on delete cascade,
  card_id text references public.cards(id) on delete cascade,
  copies int not null default 1 check (copies >= 0),   -- exemplaires dans le paquet du jeu de base
  rarity text not null default 'commune' check (rarity in ('commune','rare','epique','legendaire')),
  primary key (collection_id, card_id)
);
create table if not exists public.settings (
  key text primary key, value jsonb not null
);

alter table public.cards enable row level security;
alter table public.collections enable row level security;
alter table public.collection_cards enable row level security;
alter table public.settings enable row level security;
do $$ declare t text; begin
  foreach t in array array['cards','collections','collection_cards','settings'] loop
    execute format('drop policy if exists "lecture publique" on public.%I', t);
    execute format('create policy "lecture publique" on public.%I for select using (true)', t);
    execute format('drop policy if exists "admin ecrit" on public.%I', t);
    execute format('create policy "admin ecrit" on public.%I for all using (public.is_admin()) with check (public.is_admin())', t);
  end loop;
end $$;

-- ---------- données de départ : le jeu de base ----------
insert into public.cards (id, name, kind, gold, text, value, on_play, spy, epic, image) values
 ('oeuf','Oeuf','egg',false,'Se pose sur un emplacement vide. Début de l''évolution.',null,null,false,false,'assets/cards/oeuf.png'),
 ('oeuf_or','Oeuf en Or','egg',true,'Début de la suite d''or. Oeuf, Poussin et Poule en Or posés ensemble : la Poule rapporte 3 fois plus.',null,null,false,false,'assets/cards/oeuf_or.png'),
 ('poussin','Poussin','chick',false,'Se pose sur un Oeuf. Sur un Oeuf en Or, il brise la suite d''or.',null,null,false,false,'assets/cards/poussin.png'),
 ('poussin_or','Poussin en Or','chick',true,'Se pose sur un Oeuf en Or pour continuer la suite d''or.',null,null,false,false,'assets/cards/poussin_or.png'),
 ('poussin_cuistot','Poussin Cuistot','chick',false,'Poussin : +1 nugget immédiat quand tu le poses sur un Oeuf.',null,1,false,false,'assets/cards/poussin_cuistot.png'),
 ('pouss_infiltre','Pouss''infiltré','infiltre',false,'Poussin déguisé en Poule : se pose directement sur un Oeuf et compte comme une Poule (à cuire en usine).',null,null,false,false,'assets/cards/pouss_infiltre.png'),
 ('poule','Poule','hen',false,'Se pose sur un Poussin. À cuire en usine pour gagner des nuggets.',null,null,false,false,'assets/cards/poule.png'),
 ('poule_rousse','Poule Rousse','hen',false,'Poule classique, look spécial.',null,null,false,false,'assets/cards/poule_rousse.png'),
 ('poule_or','Poule en Or','hen',true,'Ne se pose que sur une suite d''or complète (Oeuf et Poussin en Or). Rapporte 3 fois une Poule classique.',null,null,false,false,'assets/cards/poule_or.png'),
 ('poule_espion','Poul''espion','hen',false,'Poule : quand tu la poses, tu vois la main de l''adversaire.',null,null,true,false,'assets/cards/poule_espion.png'),
 ('poule_epique','Poul''épique','hen',false,'Compte comme une Poule en Or si l''Oeuf du dessous est en Or (même si la suite est brisée). Sinon, Poule classique.',null,null,false,true,'assets/cards/poule_epique.png'),
 ('usine','Usine','factory',false,'Se pose sur ton emplacement d''usine. Chaque Poule cuite rapporte 1 nugget.',1,null,false,false,'assets/cards/usine.png'),
 ('usine_rouge','Usine Rouge','factory',false,'Se pose sur ton emplacement d''usine. Chaque Poule cuite rapporte 2 nuggets.',2,null,false,false,'assets/cards/usine_rouge.png'),
 ('nugget','Nugget','instant',false,'Jouée directement : +1 nugget.',1,null,false,false,'assets/cards/nugget.png'),
 ('boite','Boîte de Nuggets','instant',false,'Jouée directement : +5 nuggets.',5,null,false,false,'assets/cards/boite.png'),
 ('ble','Blé','ble',false,'En plus de ton action : tu peux poser une Poule de plus sur un Poussin ce tour-ci.',null,null,false,false,'assets/cards/ble.png')
on conflict (id) do nothing;
insert into public.collections (id, name, description, is_base, released, cards_per_pack) values
 ('base','Jeu de base','Les cartes de la boîte de départ.',true,true,5)
on conflict (id) do nothing;
insert into public.collection_cards (collection_id, card_id, copies) values
 ('base','oeuf',10),('base','oeuf_or',2),('base','poussin',8),('base','poussin_or',2),('base','poussin_cuistot',2),
 ('base','poule',4),('base','poule_rousse',2),('base','poule_or',2),('base','poule_espion',2),('base','poule_epique',1),
 ('base','usine',2),('base','usine_rouge',1),('base','nugget',3),('base','boite',1),('base','ble',3)
on conflict (collection_id, card_id) do nothing;
insert into public.settings (key, value) values
 ('rules','{"WIN":20,"HAND":5,"SLOTS":4,"GOLD_MULT":3}'::jsonb)
on conflict (key) do nothing;

-- ---------- parties en ligne ----------
-- state : l'état complet (mains des deux joueurs) : jamais lisible par les joueurs, seulement par la fonction serveur
create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  code text unique not null,
  p0 uuid references public.profiles(id),
  p1 uuid references public.profiles(id),
  status text not null default 'waiting' check (status in ('waiting','playing','finished')),
  winner int,
  state jsonb,
  updated_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
-- ce que chaque joueur a le droit de voir (sa main, pas celle de l'autre)
create table if not exists public.match_views (
  match_id uuid references public.matches(id) on delete cascade,
  player_index int not null check (player_index in (0,1)),
  user_id uuid not null references public.profiles(id),
  view jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (match_id, player_index)
);
alter table public.matches enable row level security;
alter table public.match_views enable row level security;
drop policy if exists "match: voir ses parties (sans l'état)" on public.matches;
-- la colonne state est exclue par le revoke ci-dessous
create policy "match: voir ses parties (sans l'état)" on public.matches for select using (auth.uid() in (p0, p1) or public.is_admin());
revoke select on public.matches from anon, authenticated;
grant select (id, code, p0, p1, status, winner, updated_at, created_at) on public.matches to authenticated;
drop policy if exists "vue: voir la sienne" on public.match_views;
create policy "vue: voir la sienne" on public.match_views for select using (user_id = auth.uid());

-- temps réel : les joueurs reçoivent les mises à jour de leur vue
do $$ begin
  begin alter publication supabase_realtime add table public.match_views; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.matches; exception when duplicate_object then null; end;
end $$;

-- ---------- stockage des images de cartes (pour les nouvelles cartes créées par l'admin) ----------
insert into storage.buckets (id, name, public) values ('cards', 'cards', true) on conflict (id) do nothing;
drop policy if exists "cards: lecture publique" on storage.objects;
create policy "cards: lecture publique" on storage.objects for select using (bucket_id = 'cards');
drop policy if exists "cards: admin ecrit" on storage.objects;
create policy "cards: admin ecrit" on storage.objects for all using (bucket_id = 'cards' and public.is_admin()) with check (bucket_id = 'cards' and public.is_admin());

-- ---------- raretés ----------
alter table public.cards add column if not exists rarity text not null default 'classique';
do $$ begin
  alter table public.cards add constraint cards_rarity_check check (rarity in ('classique','rare','or','speciale','nugget'));
exception when duplicate_object then null; end $$;
alter table public.cards add column if not exists max_per_deck int check (max_per_deck >= 0);
update public.cards set rarity = 'rare' where id in ('poussin_cuistot','poule_espion','usine_rouge') and rarity = 'classique';
update public.cards set rarity = 'or' where id in ('oeuf_or','poussin_or','poule_or') and rarity = 'classique';
update public.cards set rarity = 'speciale' where id in ('poule_epique','pouss_infiltre') and rarity = 'classique';
update public.cards set rarity = 'nugget' where id in ('nugget','boite') and rarity = 'classique';
update public.cards set max_per_deck = 1 where id = 'usine_rouge' and max_per_deck is null;

alter table public.collections add column if not exists purchasable boolean not null default false;   -- booster achetable avec des nuggets
comment on column public.collection_cards.copies is 'Jeu de base : exemplaires dans le deck de départ. Autre collection : poids de tirage dans un booster.';

-- ---------- profils : nuggets ----------
alter table public.profiles add column if not exists nuggets int not null default 0 check (nuggets >= 0);
alter table public.profiles add column if not exists free_boosters int not null default 0 check (free_boosters >= 0);
alter table public.profiles add column if not exists earned_day date;
alter table public.profiles add column if not exists earned_today int not null default 0;
alter table public.matches add column if not exists rewarded boolean not null default false;

create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not public.is_admin() then
    new.role := old.role; new.suspended := old.suspended; new.id := old.id;
    new.nuggets := old.nuggets; new.free_boosters := old.free_boosters; new.earned_day := old.earned_day; new.earned_today := old.earned_today;
  end if;
  return new;
end $$;

-- ---------- collection, deck, registre des nuggets (écrits seulement par la fonction serveur) ----------
create table if not exists public.player_cards (
  user_id uuid not null references public.profiles(id) on delete cascade,
  card_id text not null references public.cards(id) on delete cascade,
  qty int not null default 0 check (qty >= 0),
  primary key (user_id, card_id)
);
create table if not exists public.player_decks (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  cards jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
create table if not exists public.nugget_ledger (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  delta int not null,
  reason text not null,
  ref text,
  created_at timestamptz not null default now()
);
alter table public.player_cards enable row level security;
alter table public.player_decks enable row level security;
alter table public.nugget_ledger enable row level security;
drop policy if exists "collection: voir la sienne" on public.player_cards;
create policy "collection: voir la sienne" on public.player_cards for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "deck: voir le sien" on public.player_decks;
create policy "deck: voir le sien" on public.player_decks for select using (user_id = auth.uid() or public.is_admin());
drop policy if exists "registre: voir le sien" on public.nugget_ledger;
create policy "registre: voir le sien" on public.nugget_ledger for select using (user_id = auth.uid() or public.is_admin());

-- ---------- cadeau de départ : deck de base + 1 booster ----------
create or replace function public.give_starter(uid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.player_cards (user_id, card_id, qty)
    select uid, cc.card_id, cc.copies from public.collection_cards cc join public.collections c on c.id = cc.collection_id
    where c.is_base and cc.copies > 0 on conflict (user_id, card_id) do nothing;
  insert into public.player_decks (user_id, cards)
    select uid, coalesce(jsonb_object_agg(cc.card_id, cc.copies), '{}'::jsonb) from public.collection_cards cc join public.collections c on c.id = cc.collection_id
    where c.is_base and cc.copies > 0 on conflict (user_id) do nothing;
end $$;
revoke execute on function public.give_starter(uuid) from public, anon, authenticated;

create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare base text; candidate text; n int := 0;
begin
  base := coalesce(nullif(trim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1));
  base := left(regexp_replace(base, '[^A-Za-z0-9_\-]', '', 'g'), 16);
  if char_length(base) < 3 then base := 'joueur'; end if;
  candidate := base;
  while exists (select 1 from public.profiles where lower(username) = lower(candidate)) loop
    n := n + 1; candidate := base || n::text;
  end loop;
  insert into public.profiles (id, username, free_boosters) values (new.id, candidate, 1);
  perform public.give_starter(new.id);
  return new;
end $$;

-- comptes déjà existants : deck de base + 1 booster offert
do $$ declare r record; begin
  for r in select id from public.profiles p where not exists (select 1 from public.player_cards where user_id = p.id) loop
    perform public.give_starter(r.id);
    update public.profiles set free_boosters = free_boosters + 1 where id = r.id;
  end loop;
end $$;

-- ---------- réglages ----------
insert into public.settings (key, value) values
 ('deck','{"SIZE":45,"MIN":{"egg":10,"chick":10,"hen":8,"factory":2},"MIN_GRAY_FACTORY":1,"CAPS":{"rare":6,"or":6,"speciale":2,"nugget":4}}'::jsonb),
 ('economy','{"BOOSTER_PRICE":50,"SPECIAL_CHANCE":0.25,"DAILY_CAP":100,"RECYCLE":{"classique":5,"rare":15,"or":20,"speciale":30,"nugget":5}}'::jsonb)
on conflict (key) do nothing;

-- ---------- première collection de boosters (cartes existantes, en attendant les recolors) ----------
insert into public.collections (id, name, description, is_base, released, purchasable, cards_per_pack) values
 ('collection_1','Collection 1 (test)','Première collection de boosters : cartes existantes, en attendant les vrais recolors.',false,true,true,3)
on conflict (id) do nothing;
insert into public.collection_cards (collection_id, card_id, copies) values
 ('collection_1','oeuf',10),('collection_1','poussin',10),('collection_1','poule',10),('collection_1','poule_rousse',10),('collection_1','ble',8),('collection_1','usine',6),
 ('collection_1','poussin_cuistot',4),('collection_1','poule_espion',4),('collection_1','usine_rouge',2),
 ('collection_1','oeuf_or',2),('collection_1','poussin_or',2),('collection_1','poule_or',2),
 ('collection_1','nugget',4),('collection_1','boite',1),
 ('collection_1','poule_epique',3),('collection_1','pouss_infiltre',3)
on conflict (collection_id, card_id) do nothing;

-- ---------- premier administrateur ----------
-- Après ta première inscription dans le jeu, lance cette ligne en remplaçant TON_PSEUDO :
--   update public.profiles set role = 'admin' where username = 'TON_PSEUDO';
