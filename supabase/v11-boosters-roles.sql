-- v11 : boosters en inventaire (achetés en boutique, ouverts depuis la collection) ; création de contenu réservée au propriétaire.

-- 1) propriétaire
create or replace function public.is_owner() returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and role = 'owner' and not suspended)
$$;
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated;

-- cartes, collections, séries, réglages : écriture réservée au propriétaire (les admins suspendent via la fonction serveur)
drop policy if exists "admin ecrit" on public.cards;
drop policy if exists "proprietaire ecrit" on public.cards;
create policy "proprietaire ecrit" on public.cards for all using (public.is_owner()) with check (public.is_owner());
drop policy if exists "admin ecrit" on public.collections;
drop policy if exists "proprietaire ecrit" on public.collections;
create policy "proprietaire ecrit" on public.collections for all using (public.is_owner()) with check (public.is_owner());
drop policy if exists "admin ecrit" on public.collection_cards;
drop policy if exists "proprietaire ecrit" on public.collection_cards;
create policy "proprietaire ecrit" on public.collection_cards for all using (public.is_owner()) with check (public.is_owner());
drop policy if exists "series admin" on public.series;
drop policy if exists "proprietaire ecrit" on public.series;
create policy "proprietaire ecrit" on public.series for all using (public.is_owner()) with check (public.is_owner());
drop policy if exists "admin ecrit" on public.settings;
drop policy if exists "proprietaire ecrit" on public.settings;
create policy "proprietaire ecrit" on public.settings for all using (public.is_owner()) with check (public.is_owner());

-- 2) inventaire de boosters
create table if not exists public.player_boosters (
  user_id uuid not null references auth.users(id) on delete cascade,
  collection_id text not null references public.collections(id) on delete cascade,
  qty int not null default 0 check (qty >= 0),
  primary key (user_id, collection_id)
);
alter table public.player_boosters enable row level security;
drop policy if exists "voir les siens" on public.player_boosters;
create policy "voir les siens" on public.player_boosters for select using (user_id = auth.uid());

create or replace function public.pp_add_boosters(p_user uuid, p_collection text, p_qty int) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_qty > 0 then
    insert into public.player_boosters (user_id, collection_id, qty) values (p_user, p_collection, p_qty)
      on conflict (user_id, collection_id) do update set qty = public.player_boosters.qty + excluded.qty;
  end if;
end $$;
create or replace function public.pp_take_booster(p_user uuid, p_collection text) returns boolean
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  update public.player_boosters set qty = qty - 1 where user_id = p_user and collection_id = p_collection and qty > 0;
  get diagnostics n = row_count;
  return n > 0;
end $$;
revoke execute on function public.pp_add_boosters(uuid, text, int) from public, anon, authenticated;
revoke execute on function public.pp_take_booster(uuid, text) from public, anon, authenticated;
grant execute on function public.pp_add_boosters(uuid, text, int) to service_role;
grant execute on function public.pp_take_booster(uuid, text) to service_role;

-- 3) les anciens « boosters offerts » deviennent de vrais boosters de la collection la plus récente
do $$
declare latest text;
begin
  select id into latest from public.collections where released and not is_base order by created_at desc limit 1;
  if latest is not null then
    insert into public.player_boosters (user_id, collection_id, qty)
      select id, latest, free_boosters from public.profiles where free_boosters > 0
      on conflict (user_id, collection_id) do update set qty = public.player_boosters.qty + excluded.qty;
    update public.profiles set free_boosters = 0 where free_boosters > 0;
  end if;
end $$;
