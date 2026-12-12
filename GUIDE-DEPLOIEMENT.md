# Guide de déploiement gratuit — Render + Neon + UptimeRobot

Aucune carte bancaire requise. Durée : environ 30 minutes.

## Ce qui a été modifié dans le code
- `src/db/index.ts` : connexion à la base par une seule variable `DATABASE_URL` (SSL activé pour Neon).
- `src/db/drizzle.config.ts` : même variable, pour créer les tables (`npm run db:push`).
- `server.ts` : port lu depuis l'hébergeur, route `/healthz` (ne touche pas la base), limitation des tentatives de connexion (8 essais / 15 min par IP et identifiant).
- `package.json` : `tsx` passe en dépendance normale, script `start` en mode production, script `db:push`, conflit `esbuild` supprimé.
- Retirés du dossier publié : le prompt maître et les captures d'écran AI Studio (ils auraient été téléchargeables par tout le monde).

## Étape 1 — Base de données (Neon)
1. Créez un compte sur https://neon.tech, puis un projet (région Europe, ex. Frankfurt).
2. Copiez la « Connection string » (elle commence par `postgresql://` et finit par `sslmode=require`).
3. Gardez-la secrète : c'est la clé de votre base.

## Étape 2 — Créer les tables (une seule fois, sur votre PC, Node.js installé)
```bash
npm install
echo 'DATABASE_URL="COLLEZ_ICI_LA_CHAINE_NEON"' > .env
npm run db:push
```
Répondez « yes » si la commande demande de confirmer. Le fichier `.env` n'est jamais publié (il est dans `.gitignore`).

## Étape 3 — GitHub (dépôt PRIVÉ)
1. Sur https://github.com, créez un dépôt, choisissez **Private**.
2. Envoyez-y tout le dossier (sans `node_modules`, `dist` ni `.env`, déjà exclus par `.gitignore`).

## Étape 4 — Hébergement (Render)
1. Sur https://render.com, connectez votre compte GitHub, puis **New + → Web Service** et choisissez le dépôt privé.
2. Réglages :
   - Runtime : **Node**
   - Build Command : `npm install --include=dev && npm run build`
   - Start Command : `npm start`
   - Instance Type : **Free**
   - Health Check Path : `/healthz`
3. Variables d'environnement (Environment) :
   - `DATABASE_URL` : la chaîne Neon
   - `SESSION_SECRET` : une longue valeur aléatoire. Pour en générer une :
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   - `INSTALL_CODE` : un code secret que vous choisissez (sert à créer le premier super admin)
   - `GEMINI_API_KEY` : clé gratuite de https://aistudio.google.com/apikey (lecture des photos de compteurs)
4. Lancez le déploiement. Vous obtenez une adresse `https://nom.onrender.com` à donner aux habitants.

## Étape 5 — Premier super admin
Ouvrez l'adresse, créez le super admin avec votre téléphone, un mot de passe fort et le `INSTALL_CODE`. Ensuite, créez les comptes des autres depuis l'application.

## Étape 6 — Supprimer le réveil (UptimeRobot)
1. Compte gratuit sur https://uptimerobot.com, **Add New Monitor**, type **HTTP(s)**.
2. URL : `https://nom.onrender.com/healthz`
3. Intervalle : **5 minutes** (Render endort le service après 15 minutes sans visite ; un ping toutes les 14 minutes laisse très peu de marge, 5 à 10 minutes est plus sûr).

La route `/healthz` ne touche pas la base : Neon peut donc s'endormir tout seul et se réveille en environ une seconde à la première connexion d'un habitant.

## Sécurité — à faire
- Dépôt GitHub en **privé**, mots de passe longs et uniques (Neon, GitHub, Render).
- Ne mettez jamais la chaîne Neon, `SESSION_SECRET` ou la clé Gemini dans un fichier du dépôt : seulement dans les variables de Render.
- Activez la double authentification (2FA) sur GitHub, Render et Neon.
- Sauvegarde mensuelle de la base : `pg_dump "VOTRE_DATABASE_URL" > sauvegarde.sql`, à garder hors ligne.
- Une fois tout validé, supprimez l'ancien service Cloud Run et la base associée.
- La clé dans `firebase-applet-config.json` est publique par conception (identifiant du projet Firebase) : ce n'est pas un secret.
