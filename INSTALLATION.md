# Installer Poule Party v3 (gratuit)

## 1. Jouer tout de suite (sans compte)
Ouvre `index.html` : partie locale à 2 sur le même écran, clic ou glisser-déposer. Rien d'autre à faire.

## 2. Activer comptes, jeu en ligne et administration
1. Crée un compte gratuit sur supabase.com, puis un projet (région Europe).
2. Menu **SQL Editor** : exécute **dans l'ordre** `supabase/schema.sql`, puis `v4-boosters.sql`, `v5-descriptions.sql`, `v6-decks.sql`, `v7-social-boutique.sql`, `v8-parties.sql`, `v9-categories-series.sql`, `v10-comptes-monnaie.sql` (codes ami, rôles, plumes d'or, écritures atomiques, nettoyage automatique) `v11-boosters-roles.sql` (boosters en inventaire, création de contenu réservée au propriétaire) `v12-image-boosters.sql` (image des boosters) `v13-pirates.sql` (série qui vole, effets Coffre et Navire, collection Pirates en brouillon) et `v14-multijoueur.sql` (parties de 2 à 8 joueurs). Projet déjà installé : n'exécute que les fichiers qui te manquent, dans l'ordre. Chaque fichier est rejouable sans danger.
3. Menu **Project Settings > API** : copie `Project URL` et la clé `anon public`, colle-les dans `js/config.js`.
4. Menu **Authentication > Providers > Email** : pour tester, désactive "Confirm email" (sinon chaque inscrit doit cliquer un lien reçu par mail).
5. Fonction serveur (arbitre des parties en ligne) : installe la CLI Supabase, puis dans ce dossier :
   `supabase login`, `supabase link --project-ref TON_REF`, `supabase functions deploy match`
6. Inscris-toi dans l'appli. Le **premier compte administrateur** devient automatiquement **propriétaire** (v10) ; sinon, dans le SQL Editor :
   `update public.profiles set role='owner' where friend_code='TON_CODE';` (ton code est dans Paramètres).
   Seul le propriétaire nomme ou retire les admins (onglet Joueurs). Le bouton Administration apparaît à la reconnexion.
7. Mot de passe oublié : dans **Authentication > URL Configuration**, mets l'adresse de ton site dans *Site URL* et *Redirect URLs*, sinon le lien de l'e-mail n'ouvre pas l'écran « nouveau mot de passe ». La longueur minimale des mots de passe se règle dans **Authentication > Providers > Email** (l'appli en exige 8).

## 3. Mettre l'appli en ligne (installable sur téléphone)
Héberge le dossier tel quel sur GitHub Pages, Netlify ou Cloudflare Pages (gratuit, HTTPS obligatoire pour l'installation). Sur téléphone : menu du navigateur > "Ajouter à l'écran d'accueil".

## 4. À vérifier
- Un projet Supabase gratuit est mis en pause après environ une semaine sans activité (se relance d'un clic).
- L'envoi d'e-mails de confirmation est limité sur l'offre gratuite.
- Google Play et App Store : frais de compte développeur et règles propres (à vérifier). Une PWA peut être emballée pour les stores plus tard.
- Comptes joueurs = données personnelles : RGPD, mentions légales, conditions d'utilisation à vérifier auprès d'un professionnel.

## Tests
`npm i` puis `npm test`, `node test/ui.smoke.js`, `node test/server.sim.js` (ce dernier demande aussi `npm i esbuild`).
