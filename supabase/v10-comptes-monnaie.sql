-- v10 : code ami, rôles (propriétaire), journal admin, plumes d'or, plafond de nuggets, écritures atomiques, nettoyage.
-- Peut être relancé sans risque. À appliquer après v9.

-- ---------- profils : code ami, pseudo modifiable, plumes d'or ----------
alter table public.profiles add column if not exists friend_code text;
alter table public.profiles add column if not exists username_changed_at timestamptz;
alter table public.profiles add column if not exists plumes int not null default 0 check (plumes >= 0);
alter table public.profiles add column if not exists plume_day date;
alter table public.profiles add column if not exists plumes_today int not null default 0;

-- code ami : PP-XXXX-XXXX (sans 0, 1, I, O pour éviter les confusions)
create or replace function public.pp_new_friend_code() returns text
language plpgsql as $$
declare alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text; i int;
begin
  loop
    c := 'PP-';
    for i in 1..8 loop
      c := c || substr(alphabet, 1 + floor(random() * 32)::int, 1);
      if i = 4 then c := c || '-'; end if;
    end loop;
    exit when not exists (select 1 from public.profiles where friend_code = c);
  end loop;
  return c;
end $$;
update public.profiles set friend_code = public.pp_new_friend_code() where friend_code is null;
alter table public.profiles alter column friend_code set default public.pp_new_friend_code();
alter table public.profiles alter column friend_code set not null;
create unique index if not exists profiles_friend_code_key on public.profiles (friend_code);
-- le pseudo reste unique, sans tenir compte des majuscules
create unique index if not exists profiles_username_lower on public.profiles (lower(username));

-- ---------- rôles : player, admin, owner (propriétaire) ----------
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('player', 'admin', 'owner'));
update public.profiles set role = 'owner'
  where id = (select id from public.profiles where role = 'admin' order by created_at limit 1)
    and not exists (select 1 from public.profiles where role = 'owner');

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role in ('admin', 'owner') and not suspended);
$$;

-- Les profils ne se modifient plus depuis l'appli : tout passe par la fonction serveur « match ».
drop policy if exists "profil: modifier le sien ou tout si admin" on public.profiles;
revoke update on public.profiles from anon, authenticated;
create or replace function public.guard_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null then
    new.id := old.id; new.username := old.username; new.role := old.role; new.suspended := old.suspended;
    new.nuggets := old.nuggets; new.free_boosters := old.free_boosters; new.earned_day := old.earned_day; new.earned_today := old.earned_today;
    new.friend_code := old.friend_code; new.username_changed_at := old.username_changed_at;
    new.plumes := old.plumes; new.plume_day := old.plume_day; new.plumes_today := old.plumes_today;
  end if;
  return new;
end $$;

-- ---------- journal des actions d'administration ----------
create table if not exists public.admin_log (
  id bigint generated always as identity primary key,
  actor uuid references public.profiles(id) on delete set null,
  actor_name text not null default '',
  action text not null,
  target uuid,
  target_name text not null default '',
  details jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
alter table public.admin_log enable row level security;
drop policy if exists "journal admin: lecture" on public.admin_log;
create policy "journal admin: lecture" on public.admin_log for select using (public.is_admin());

-- ---------- monnaies : registre, boosters et offres payables en plumes ----------
alter table public.nugget_ledger add column if not exists currency text not null default 'nuggets';
alter table public.collections add column if not exists price_nuggets int check (price_nuggets is null or price_nuggets >= 0);  -- vide = prix standard
alter table public.collections add column if not exists price_plumes int not null default 0 check (price_plumes >= 0);
alter table public.shop_offers add column if not exists price_plumes int not null default 0 check (price_plumes >= 0);
-- Plafond du jour : 50 nuggets en monnaie ; le reste ne compte que pour le score et le classement.
update public.settings set value = jsonb_set(value, '{DAILY_CAP}', '50') where key = 'economy';

-- ---------- parties : version pour refuser deux coups simultanés ----------
alter table public.matches add column if not exists rev int not null default 0;
-- un compte supprimé ne bloque plus les parties passées
alter table public.matches drop constraint if exists matches_p0_fkey;
alter table public.matches drop constraint if exists matches_p1_fkey;
alter table public.matches add constraint matches_p0_fkey foreign key (p0) references public.profiles(id) on delete set null;
alter table public.matches add constraint matches_p1_fkey foreign key (p1) references public.profiles(id) on delete set null;
alter table public.match_views drop constraint if exists match_views_user_id_fkey;
alter table public.match_views add constraint match_views_user_id_fkey foreign key (user_id) references public.profiles(id) on delete cascade;

-- ---------- cartes : ajouts et retraits atomiques (plus de cartes perdues si deux actions se croisent) ----------
create or replace function public.pp_add_cards(p_user uuid, p_cards jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k text; v int;
begin
  for k, v in select key, value::int from jsonb_each_text(p_cards) loop
    if v > 0 then
      insert into public.player_cards (user_id, card_id, qty) values (p_user, k, v)
        on conflict (user_id, card_id) do update set qty = public.player_cards.qty + excluded.qty;
    end if;
  end loop;
end $$;
-- retire p_qty exemplaires, en gardant toujours au moins p_keep (les cartes du deck de base ne se recyclent jamais)
create or replace function public.pp_take_cards(p_user uuid, p_card text, p_qty int, p_keep int default 0) returns boolean
language plpgsql security definer set search_path = public as $$
begin
  update public.player_cards set qty = qty - p_qty where user_id = p_user and card_id = p_card and p_qty > 0 and qty - p_qty >= p_keep;
  return found;
end $$;
revoke execute on function public.pp_add_cards(uuid, jsonb) from public, anon, authenticated;
revoke execute on function public.pp_take_cards(uuid, text, int, int) from public, anon, authenticated;
grant execute on function public.pp_add_cards(uuid, jsonb) to service_role;
grant execute on function public.pp_take_cards(uuid, text, int, int) to service_role;

-- ---------- temps réel : invitations et demandes d'amis arrivent sans sondage ----------
drop policy if exists "invitations: voir les siennes" on public.invites;
create policy "invitations: voir les siennes" on public.invites for select using (to_user = auth.uid() or from_user = auth.uid());
do $$ begin
  begin alter publication supabase_realtime add table public.invites; exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.friendships; exception when duplicate_object then null; end;
end $$;

-- ---------- nettoyage quotidien ----------
create or replace function public.pp_cleanup() returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.matches set status = 'finished' where status = 'waiting' and updated_at < now() - interval '1 day';
  update public.matches set status = 'finished' where status = 'playing' and updated_at < now() - interval '7 days';
  delete from public.matches where status = 'finished' and updated_at < now() - interval '30 days';
  delete from public.invites where created_at < now() - interval '2 days';
  delete from public.shop_purchases where key like 'daily:%' and updated_at < now() - interval '3 days';
  delete from public.nugget_ledger where created_at < now() - interval '400 days';
  delete from public.admin_log where created_at < now() - interval '400 days';
end $$;
revoke execute on function public.pp_cleanup() from public, anon, authenticated;
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('pp-cleanup', '17 3 * * *', 'select public.pp_cleanup()');
exception when others then
  raise notice 'pg_cron indisponible (%) : lance select public.pp_cleanup() de temps en temps.', sqlerrm;
end $$;
