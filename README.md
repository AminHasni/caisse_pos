# caisse_pos

<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/fff3ac99-d576-44a8-98ad-a9064696af13

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Set the `GEMINI_API_KEY` in [.env.local](.env.local) to your Gemini API key
3. Run the app:
   `npm run dev`

## Backend Node.js, Express et MySQL

L’application Electron active utilise `RemoteApp` et le pont IPC sécurisé pour appeler l’API distante. L’API Node.js/Express utilise exclusivement `mysql2/promise` et MySQL. Elle fournit l’authentification, le bootstrap administrateur, le CRUD du catalogue (produits, catégories, clients, fournisseurs), ainsi que les routes de vente, de sessions de caisse, de mouvements et ajustements de stock et de rapports.

L’API se lance avec `npm run api:dev`. Initialisez une base MySQL neuve à partir de `database/mysql_schema.sql`, puis appliquez les migrations `001` à `004` dans l’ordre. Les tests et builds sont `npm run test:api`, `npm run lint`, `npm run api:build` et `npm run build:desktop`.

Le backend local précédent, ses chemins de persistance locale et ses artefacts ont été retirés. Les anciennes données locales et leurs sauvegardes ont été supprimées comme demandé; elles ne sont pas migrées. Configuration serveur : `.env.example`; configuration desktop sans identifiants MySQL : `.env.desktop.example`. Voir [docs/mysql-rest-migration.md](docs/mysql-rest-migration.md) pour le déploiement.
