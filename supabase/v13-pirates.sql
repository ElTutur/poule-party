-- v13 : extension Pirate (série qui vole, Coffre au trésor, Navire). Rejouable.
alter table public.cards add column if not exists fx text;
alter table public.cards drop constraint if exists cards_fx_check;
alter table public.cards add constraint cards_fx_check check (fx is null or fx in ('ship', 'gamble'));
alter table public.series add column if not exists steal int not null default 0;
alter table public.series drop constraint if exists series_steal_check;
alter table public.series add constraint series_steal_check check (steal >= 0 and steal <= 20);

insert into public.series (id, name, multiplier, description, sort, steal)
values ('pirate', 'Pirate', 1, 'Oeuf de kraken, Poussin requin, Poule mégalodon : la Poule cuite vole 3 nuggets à l''adversaire (à la place du gain de l''usine).', 2, 3)
on conflict (id) do update set name = excluded.name, multiplier = excluded.multiplier, description = excluded.description, steal = excluded.steal;

insert into public.cards (id, name, kind, series, rarity, value, fx, max_per_deck, text) values
 ('oeuf_kraken', 'Oeuf de Kraken', 'egg', 'pirate', 'classique', null, null, null, 'Version pirate de l''Oeuf : se pose sur un emplacement vide. Avec un Poussin requin puis une Poule mégalodon, la cuisson vole 3 nuggets à l''adversaire.'),
 ('poussin_requin', 'Poussin Requin', 'chick', 'pirate', 'classique', null, null, null, 'Se pose sur n''importe quel Oeuf. Sur un Oeuf de kraken, il garde la suite pirate ; sinon il compte comme un Poussin classique.'),
 ('poule_megalodon', 'Poule Mégalodon', 'hen', 'pirate', 'classique', null, null, null, 'Se pose sur n''importe quel Poussin. Cuite avec l''Oeuf de kraken et le Poussin requin dessous, elle vole 3 nuggets à l''adversaire à la place du gain de l''usine (s''il en a moins de 3, tu prends ce qu''il a). S''il n''en a aucun, elle rapporte comme une Poule classique.'),
 ('coffre_tresor', 'Coffre au Trésor', 'instant', null, 'rare', 3, 'gamble', 1, 'Action immédiate : une chance sur deux de gagner 3 nuggets, une chance sur deux d''en perdre 3 (jamais sous 0).'),
 ('navire', 'Navire', 'factory', null, 'speciale', 2, 'ship', 1, 'Se pose sur ton emplacement d''usine. Chaque Poule cuite rapporte 3 ou 1 nugget, au hasard (une chance sur deux). Une seule par deck.')
on conflict (id) do nothing;

-- collection « Pirates » en brouillon : à publier et mettre en vente depuis l'écran Admin
insert into public.collections (id, name, description, is_base, released, purchasable, cards_per_pack)
values ('pirates', 'Pirates', 'Kraken, requins, mégalodons, coffres et navires : l''extension des mers.', false, false, false, 3)
on conflict (id) do nothing;
insert into public.collection_cards (collection_id, card_id, copies) values
 ('pirates', 'oeuf_kraken', 5), ('pirates', 'poussin_requin', 5), ('pirates', 'poule_megalodon', 4), ('pirates', 'coffre_tresor', 3), ('pirates', 'navire', 2)
on conflict (collection_id, card_id) do nothing;
