-- v12 : image des boosters (collections.image) ; envoi d'images réservé au propriétaire
alter table public.collections add column if not exists image text;
drop policy if exists "cards: admin ecrit" on storage.objects;
drop policy if exists "cards: proprietaire ecrit" on storage.objects;
create policy "cards: proprietaire ecrit" on storage.objects for all
  using (bucket_id = 'cards' and public.is_owner()) with check (bucket_id = 'cards' and public.is_owner());
