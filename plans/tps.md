# Plan des TP

Trois TP **progressifs**, organisés par fonctionnalité : chacun part de la correction du précédent et ajoute une brique à la plateforme. Quand l'ordre logique des TP et l'ordre du cours divergent, l'enchaînement des TP prime.

| TP  | Fonctionnalité   | Placé après                              | Durée  | Branche de départ               |
| --- | ---------------- | ---------------------------------------- | ------ | ------------------------------- |
| 1   | Authentification | 201, section _Sécurité_                  | 2 h 30 | `base-tp1`                      |
| 2   | Recettes         | à la suite, fin du 201                   | 2 h    | `base-tp2` (correction du TP 1) |
| 3   | Enrichissement   | 203, section _Patterns de communication_ | 2 h    | `base-tp3` (correction du TP 2) |

## Principes

- **Guidé** : parties courtes, code fourni par étapes, checklist et commit à la fin de chaque partie (format des TP WebMobile).
- **Starter** : le passe-partout est fourni (apps Nest vides, schémas Mongoose, helpers, front, Docker) ; les étudiants écrivent ce qui porte la notion du cours.
- **Bonus** : une question posée aux étudiants, dont la réponse est du code présent dans le projet de référence (`main`).
- **Questions de réflexion** : les améliorations de production retirées du projet (rate-limit, clé asymétrique, idempotence...) ne sont pas codées, elles sont posées en fin de TP.

## Le projet de référence (`main`)

Version allégée, sans les améliorations de production :

| Communication             | Entre                            | Notion                               |
| ------------------------- | -------------------------------- | ------------------------------------ |
| REST                      | front → gateway                  | API publique, documentée par Swagger |
| gRPC                      | gateway → user, gateway → recipe | contrats `.proto`                    |
| Événements NATS JetStream | recipe → enricher ← job runner   | asynchrone, cohérence à terme        |
| Jobs BullMQ               | enricher → job runner            | tâches longues avec retries          |

- **Sécurité** : JWT HS256 signé par le user service, vérifié par la gateway avec le secret partagé, sans appel au user service (sans état).
- **Données** : une base MongoDB par service qui en a besoin (`user-db`, `recipe-db`), pré-remplie par des fixtures.
- **Hors périmètre** : modification d'une recette, suppression de compte, rate-limit, rotation des clés, idempotence, circuit breaker.

---

## TP 1 – Authentification

**Accroche** : « Le front ne parle qu'à la gateway. Qui vérifie le mot de passe, et comment la gateway sait-elle ensuite qui fait chaque requête ? »

**Notions** : gateway comme point d'entrée unique, REST (`/auth/register`, `/auth/login`, `/me`), gRPC (contrat fourni), hachage argon2id, JWT HS256 sans état, guard, base dédiée.

**Fourni** : `user.proto`, le schéma `User`, `hashPassword` / `verifyPassword`, les apps Nest gateway et user vides, le front.

| Partie             | Durée  | Les étudiants                                                                                               | Ils observent                            |
| ------------------ | ------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1. Préparation     | 15 min | lancent l'infra et le front, lisent `user.proto`                                                            | la connexion échoue                      |
| 2. Le user service | 45 min | microservice gRPC, `Register` (`ALREADY_EXISTS`), `Login` (signature du JWT, claims `sub`, `email`, `name`) |                                          |
| 3. La gateway REST | 45 min | client gRPC, `POST /auth/register` et `/auth/login` avec DTO validés, filtre gRPC → HTTP (409, 401, 400)    | inscription et connexion depuis le front |
| 4. Le guard JWT    | 30 min | guard global, `@Public()`, `GET /me` construit à partir des claims                                          | `/me` répond même user service coupé     |
| 5. Bilan           | 15 min | checklist, questions                                                                                        |                                          |

**Bonus** : « Un développeur front rejoint le projet. Comment lui permettre d'utiliser vos routes sans lire votre code ? » → Swagger.

**Questions de réflexion**

- Moindre privilège avec un secret partagé → clé privée chez le user service, clé publique à la gateway (EdDSA/RS256, JWKS).
- Le contenu d'un JWT est lisible → rien de sensible dedans, sinon JWE ou token opaque.
- Brute force sur `/auth/login` → rate-limit par IP, compteurs dans Redis.

## TP 2 – Recettes

**Accroche** : « Une recette appartient à son auteur. Comment le recipe service sait-il qui fait la requête, alors que seule la gateway voit le token ? »

**Notions** : contrat gRPC écrit par les étudiants, métadonnées gRPC (identité propagée), ressource REST `/recipes`, authentification contre autorisation (401 / 403), autorisation par propriétaire dans le service qui détient la donnée, base dédiée.

**Fourni** (`base-tp2` = correction du TP 1, plus) : l'app recipe connectée à `recipe-db` (schéma `Recipe`, sans route), `recipe-db` et ses fixtures, l'adresse du recipe service dans la config de la gateway.

| Partie               | Durée  | Les étudiants                                                                                                                  | Ils observent                                                                     |
| -------------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------- |
| 1. Le contrat        | 35 min | récupèrent `base-tp2`, écrivent `recipe.proto` d'après un cahier des charges, son miroir TypeScript, la métadonnée `x-user-id` | `pnpm typecheck` passe                                                            |
| 2. Le recipe service | 35 min | serveur gRPC : `ListRecipes`, `GetRecipe`, `CreateRecipe`, `DeleteRecipe`, `NOT_FOUND`, `PERMISSION_DENIED`                    | le service écoute sur 50052                                                       |
| 3. La ressource REST | 40 min | client gRPC, DTO, `GET`, `POST`, `DELETE` sur `/recipes` avec l'identité en metadata, filtre complété (404, 403)               | Alice reçoit un 403 sur une recette de Bob ; « par auteur inconnu » dans le front |
| 4. Bilan             | 10 min | checklist, questions                                                                                                           |                                                                                   |

Le message `Recipe` du TP 2 n'a ni `description` ni `status` : le TP 3 les ajoute (numéros 7 et 8), une évolution compatible du contrat.

**Bonus** : « Le front affiche "par auteur inconnu" : le recipe service ne connaît que l'id de l'auteur. Comment afficher son nom ? » → composition d'API, `GetUsers` en un seul appel. Puis : user service coupé, la liste tombe en 503.

**Questions de réflexion**

- Le recipe service croit l'en-tête `x-user-id` sur parole → acceptable sur un réseau interne, sinon mTLS ou token propagé.
- Revalider dans le service ce que la gateway valide déjà → oui, défense en profondeur.
- User service en panne pendant la composition → deadline, circuit breaker, mode dégradé.

## TP 3 – Enrichissement

**Accroche** : « Générer une description prend plusieurs secondes, et le fournisseur échoue parfois. Faut-il faire attendre l'utilisateur ? »

**Notions** : événements NATS JetStream (stream, consumer durable, ack), jobs BullMQ contre événements, cohérence à terme (polling du front), découplage et tolérance aux pannes.

**Fourni** (`base-tp3` = correction du TP 2, plus) : `@recipes/messaging`, `events.ts` vide (chaque service y déclare ce qu'il publie), le contrat du job runner (`jobs.ts`, sans tentatives, avec `correlationId` et `replyTo`), les apps enricher et job runner configurées mais vides (`buildPrompt`, le client LLM compatible OpenAI), le faux LLM, Redis et NATS dans Compose, l'adresse de NATS dans la config du recipe service, le client gRPC du recipe service dans les dépendances et la config de l'enricher, des fixtures déjà enrichies.

| Partie           | Durée  | Les étudiants                                                                                                                                                      | Ils observent                                                                              |
| ---------------- | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| 1. Les contrats  | 25 min | récupèrent `base-tp3`, `description` et `status` (7 et 8) dans le `.proto`, le TS, le schéma et `toDto`                                                            | statut et description vides sur les recettes du TP 2                                       |
| 2. Publier       | 25 min | déclarent `recipe.created`, statut `pending` à la création, publication                                                                                            | messages dans le monitoring NATS, aucun consumer                                           |
| 3. L'enricher    | 25 min | événement ou job, contrat du job runner et adresse de retour ; déclarent `enricher.llm-reply`, consomment `recipe.created`, déposent un job `llm`                  | les jobs attendent dans Redis, y compris ceux de la partie 2                               |
| 4. Le job runner | 20 min | écrivent le processor (exercice) : appel au LLM, réponse sur `replyTo`, avec le `correlationId`                                                                    | la file se vide                                                                            |
| 5. Le retour     | 25 min | écrivent `SetDescription` (exercice : `.proto`, miroir TS, recipe service) ; puis le consumer `enricher.llm-reply` de l'enricher, qui l'appelle en gRPC (exercice) | la description apparaît, pour toutes les recettes en attente                               |
| 6. Casser        | 15 min | relancent sans l'enricher, sans le job runner, puis sans le recipe service (`pnpm --filter '!...'`)                                                                | le message attend dans le stream, le job dans Redis, la réponse revient : rien n'est perdu |
| 7. Bilan         | 10 min | checklist, questions                                                                                                                                               |                                                                                            |

Les recettes créées au TP 2 n'ont pas de `status` en base : pas de défaut dans le schéma (Mongoose l'appliquerait à la lecture, et le front les rafraîchirait sans fin), le contrôleur pose `pending` à la création et `toDto` renvoie `''` pour les anciennes.

**Bonus** : « Avec `FAKE_FAILURE_RATE=1`, que devient une nouvelle recette, et comment la sauver ? » → elle reste `pending` (le job échoue une fois, en silence) ; tentatives avec backoff dans `LLM_JOB_OPTIONS`, réponse `failed` à la dernière tentative, statut `failed`.

**Questions de réflexion**

- Pourquoi l'enricher n'appelle pas le LLM lui-même → isolation de la clé d'API, mise à l'échelle, retries centralisés.
- Qui peut appeler `SetDescription` → tout service du réseau interne : isolation réseau, authentification entre services (mTLS).
- `recipe.created` livré deux fois → consommateur idempotent, `jobId` stable.
- Création de recettes sans limite → rate-limit par utilisateur.
- Quota du fournisseur avec plusieurs job runners → limiteur BullMQ partagé dans Redis.
- Réponse du LLM non conforme → la valider avant de l'enregistrer.

## Avancement

- [x] Projet de référence allégé (`main`)
- [x] Starter du TP 1 (`base-tp1`)
- [x] Support du TP 1 : `courses/modules/DEVAPI/201-webservices/tp1`
- [x] Starter du TP 2 (`base-tp2`, avec la correction du TP 1)
- [x] Support du TP 2 : `courses/modules/DEVAPI/201-webservices/tp2`
- [x] Starter du TP 3 (`base-tp3`, avec la correction du TP 2)
- [x] Support du TP 3 : `courses/modules/DEVAPI/203-microservices/tp3`
