# API MySQL distante — migration par étapes

## État

L’application Electron active utilise `RemoteApp` et appelle l’API Node.js/Express via IPC sécurisé. L’API est connectée à MySQL uniquement et fournit l’authentification, le catalogue, les ventes, les sessions de caisse, les mouvements et ajustements de stock ainsi que les rapports. Les secrets MySQL restent côté serveur; Electron ne reçoit que l’URL publique de l’API et des préférences non sensibles.

L’ancien serveur local et ses dépendances ont été retirés. Les anciennes données et sauvegardes locales ont été supprimées sans migration, comme demandé. Après une première authentification réussie, le client restaure automatiquement la session à chaque lancement avec un refresh token chiffré par `safeStorage`; l’écran de connexion réapparaît après déconnexion, révocation ou expiration. Aucun mot de passe n’est enregistré et l’authentification serveur reste obligatoire.

## Démarrage local

1. Copier `.env.example` vers `.env` sur le serveur API uniquement; ne jamais mettre ce fichier sur un poste Electron.
2. Configurer un compte MySQL dédié avec `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD` et `MYSQL_DATABASE`.
3. Générer deux secrets JWT indépendants d’au moins 32 octets; générer également `API_BOOTSTRAP_TOKEN` pour la première installation.
4. Créer le schéma depuis `database/mysql_schema.sql`, puis appliquer dans l’ordre `001_api_refresh_sessions.sql`, `002_catalog_soft_delete.sql`, `003_api_bootstrap_state.sql` et `004_pos_sale_idempotency.sql`.
5. Appliquer `database/mysql_least_privilege.sql` après création de toutes les tables.
6. Lancer `npm run api:dev` sur l’hôte API. Il écoute par défaut sur `127.0.0.1:3001`.
7. Dans Electron, copier `.env.desktop.example` sous le nom `.env.desktop` dans le dossier `userData` ou à côté de l’exécutable et régler `POS_API_URL=https://api.example.tn`.
8. Tester `GET /api/v1/health`, puis exécuter `npm run test:api`.

L’écran « Première installation » utilise `POST /api/v1/auth/bootstrap` pour créer le premier administrateur (ou attribuer un mot de passe à un administrateur existant via son ID). Le jeton bootstrap est fourni depuis le serveur, transmis dans un en-tête protégé, jamais conservé par Electron. Après la configuration, retirer `API_BOOTSTRAP_TOKEN` de l’environnement serveur et redémarrer l’API.

L’API de connexion utilise `pos_users.username` ou `pos_users.email` et vérifie `pos_users.password_hash` avec bcrypt. Aucun mot de passe par défaut n’est fourni.

## Routes d’authentification livrées

- `POST /api/v1/auth/bootstrap` — premier administrateur, protégé par un secret d’installation et limité en débit.
- `POST /api/v1/auth/login` — identifiant et mot de passe; limite de tentatives; réponses d’échec génériques.
- `POST /api/v1/auth/refresh` — rotation du refresh token, dont seul le SHA-256 est conservé côté MySQL.
- `POST /api/v1/auth/logout` — révocation par session; demande un access token valide.
- `GET /api/v1/health` — vérifie le pool MySQL.
- `/api/v1/catalog/{products,categories,customers,suppliers}` — CRUD, soft-delete, lecture authentifiée et écriture réservée aux administrateurs.
- `/api/v1/pos/shifts/*`, `/api/v1/pos/sales`, `/api/v1/pos/cash-movements` — sessions de caisse, ventes transactionnelles et mouvements d’espèces.
- `/api/v1/pos/stock/*` — ajustements et historique des mouvements; les ajustements sont réservés aux administrateurs.
- `/api/v1/pos/reports/{daily,top-products}` — rapports réservés aux administrateurs.

Les requêtes SQL utilisent `mysql2/promise` et des paramètres liés. Les tokens ne doivent jamais être écrits dans les logs.

## Déploiement prévu

Le processus Node écoute uniquement sur `127.0.0.1`; Nginx termine TLS et relaie vers `127.0.0.1:3001`. Ouvrir uniquement les ports 80/443 sur le VPS et limiter le port MySQL à l’hôte API par pare-feu et règles MySQL. Utiliser un certificat Let’s Encrypt, renouvellement automatique, TLS 1.2+, et conserver les secrets dans l’environnement PM2 ou un gestionnaire de secrets.

Exemple Nginx minimal à adapter au domaine et au certificat :

```nginx
server {
    listen 443 ssl http2;
    server_name api.example.tn;
    ssl_certificate /etc/letsencrypt/live/api.example.tn/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/api.example.tn/privkey.pem;

    location / {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
    }
}
```

Définir `API_TRUST_PROXY=true` uniquement lorsque l’API est effectivement derrière le proxy de confiance. Avec PM2, lancer `npm run api:build`, puis `npm run api:start`; configurer le redémarrage au boot et surveiller les logs sans y inclure de secrets.

## Sécurité avant production

- Utilisateur MySQL dédié, droits minimaux, réseau MySQL inaccessible aux postes clients.
- `MYSQL_SSL=true` pour une liaison chiffrée entre API et MySQL lorsque le serveur le supporte.
- Deux secrets JWT aléatoires différents; rotation planifiée et aucun secret dans le dépôt.
- `API_CORS_ORIGINS` limité aux origines réellement nécessaires. CORS n’est pas un mécanisme d’authentification.
- HTTPS obligatoire côté clients; l’API doit rester derrière Nginx et ne pas écouter publiquement.
- Sauvegardes MySQL testées, mises à jour de sécurité, alertes sur échecs et verrouillages de connexion.
- Le stockage applicatif est MySQL côté serveur; le client Electron n’a aucun stockage de secours local.
