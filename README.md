# Ricochet

Cartes d'étude : importer une liste, l'étudier de cinq façons, revoir chaque carte au bon moment.

> **Première version (V0).** L’app est fonctionnelle, mais ce n’est qu’un début : elle sera améliorée plus tard.

[![Voir la vidéo de lancement (22 s)](brag-output/brag.jpg)](brag-output/brag.mp4)

[Voir la vidéo](brag-output/brag.mp4) · [Ouvrir l’app](https://ricochet-olive.vercel.app)

## Lancer

    npm install
    npm run dev      # sans .env.local : mode essai, données dans le navigateur
    npm test         # logique + règles d'accès de la base
    npm run build

## En ligne

- App : https://ricochet-olive.vercel.app, déployée avec `vercel deploy --prod`
- Tables : `npx supabase db push --remote`
- Réglages des comptes (`supabase/config.toml`) : `npx supabase config push`
- Vérifier l'isolation des comptes : `npx supabase db query --remote -f supabase/rls_check.sql` doit finir par « TOUT EST BON »
- Fermer les inscriptions : `enable_signup = false` sous `[auth]`, puis `npx supabase config push`
- Courriels (« Mot de passe oublié ») : le SMTP se règle dans Supabase, jamais dans ce dépôt. Le modèle `supabase/templates/recovery.html` part avec `npx supabase config push`, refusé tant que le SMTP n’est pas branché.

## Vidéo

`node brag-output/video/render.mjs` refait la vidéo en filmant la vraie app (macOS, Chrome et Xcode).
