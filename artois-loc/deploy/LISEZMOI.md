# Artois Loc · mise en ligne sur www.artoisloc.fr

Ce dossier transforme l'appli actuelle (Claude) en vrai site, **sans changer l'appli** :
- `www.artoisloc.fr` → le site client (catalogue, panier, réservation en ligne)
- `www.artoisloc.fr/gestion` → ta gestion (protégée par e-mail + mot de passe)

## Les 4 services (offre gratuite, comptes déjà existants)

| Service | Rôle | Compte à créer |
|---|---|---|
| **OVH** | le nom de domaine `artoisloc.fr` | déjà prévu |
| **Vercel** | héberge le site | déjà créé |
| **Supabase** | base de données, connexion, photos | déjà créé → nouveau projet « artois-loc » (région Europe) |
| **Resend** | envoie les e-mails (réservations, bons de sortie) | déjà créé |

## Étapes (Claude les fait avec toi, dans l'ordre)

1. **Supabase** : créer le projet → *SQL Editor* → coller `supabase/schema.sql` → *Run*.
   - *Authentication > Providers* : activer **Email** et **Anonymous sign-ins**.
   - *Authentication > Users* : créer l'utilisateur `artoislocation@gmail.com` avec ton mot de passe.
   - *Authentication > URL configuration* : Site URL = `https://www.artoisloc.fr`.
2. **Resend** : ajouter le domaine `artoisloc.fr` → Resend donne 3-4 lignes DNS à copier dans OVH (zone DNS). Créer une clé API.
3. **Fonctions e-mail** (Supabase) : déployer `notify` et `send-mail`, avec les secrets :
   - `RESEND_API_KEY` (la clé Resend)
   - `MAIL_FROM` = `Artois Loc <reservations@artoisloc.fr>`
   - `NOTIFY_TO` = `artoislocation@gmail.com`
   - `SITE_ORIGIN` = `https://www.artoisloc.fr`
4. **Config du site** : copier `config.example.js` en `config.js`, y mettre l'adresse et la clé *anon* de Supabase.
5. **Construire** : `bash build.sh` → crée `dist/`.
6. **Vercel** : envoyer le dossier `dist/` (`npx vercel deploy dist --prod`, ou nouveau projet sur vercel.com).
   - *Settings > Domains* : ajouter `www.artoisloc.fr` et `artoisloc.fr` → Vercel donne les lignes DNS à mettre dans OVH. Le HTTPS se fait tout seul.
   - (Netlify marche aussi : `dist/` contient déjà `_redirects` et `_headers`.)
7. **Transférer les données** : exporter le parc, les locations, les clients, les réglages et les photos depuis l'appli actuelle (Claude s'en charge), puis :
   `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node import.mjs export.json photos/`
8. **Google** : *Google Search Console* → ajouter `artoisloc.fr` → envoyer `https://www.artoisloc.fr/sitemap.xml`.
   Et créer la fiche **Google Business Profile** (c'est elle qui fait apparaître Artois Loc sur Google Maps).

## Ce que fait chaque fichier

- `shim.js` : fait croire à l'appli qu'elle tourne toujours chez Claude (base, photos, e-mails, utilisateur) mais branche tout sur Supabase.
- `supabase/schema.sql` : la base + les règles de sécurité (un visiteur ne voit que le catalogue et ne peut écrire que sa propre réservation ; seul le compte gestion voit les clients, le parc, les locations).
- `supabase/functions/notify` : e-mail immédiat à `artoislocation@gmail.com` à chaque réservation (une seule fois par réservation).
- `supabase/functions/send-mail` : envoi du bon de sortie / récap de retour au client (réservé au compte gestion).
- `head.html`, `public/` : référencement Google, image de partage (Facebook, WhatsApp), icône d'écran d'accueil.
- `build.sh` : assemble le tout dans `dist/` (réglages Vercel `vercel.json`, et Netlify `_redirects` / `_headers`).
- `import.mjs` : copie les données actuelles dans Supabase.

## Sur le téléphone

- Clients : ouvrir `www.artoisloc.fr` → *Partager* → *Sur l'écran d'accueil* → icône Artois Loc.
- Toi : ouvrir `www.artoisloc.fr/gestion` → même chose → icône « Gestion ».

## Ne jamais mettre dans un fichier ou dans le chat

La clé `service_role` de Supabase et la clé Resend : elles se collent uniquement dans les réglages de Supabase (secrets), jamais dans `config.js`.
