# Architecture

Une recette publiée est **enrichie en arrière-plan** : un LLM rédige sa description. Le front ne parle qu'à la gateway, et interroge la recette jusqu'à ce que son statut quitte `pending`.

```mermaid
flowchart TB
  front["Front React<br/>(polling)"]
  gw["Gateway<br/>REST · Swagger · JWT"]

  subgraph sync["Services gRPC"]
    user["User<br/>comptes · tokens"]
    userdb[("MongoDB<br/>user-db")]
    recipe["Recipe<br/>CRUD"]
    recipedb[("MongoDB<br/>recipe-db")]
  end

  nats{{"NATS JetStream<br/>événements"}}

  subgraph async["Traitements asynchrones"]
    enricher["Enricher<br/>prompts"]
    queue[("Redis<br/>BullMQ")]
    runner["Job runner"]
  end

  llm["Fournisseur LLM<br/>faux par défaut"]

  front -- "REST" --> gw
  gw -- "gRPC" --> user
  gw -- "gRPC" --> recipe
  enricher -- "gRPC SetDescription" --> recipe
  user --- userdb
  recipe --- recipedb

  recipe -- "recipe.created" --> nats
  runner -- "enricher.llm-reply" --> nats
  nats -- "recipe.created<br/>enricher.llm-reply" --> enricher

  enricher -- "job llm" --> queue
  queue -- "job llm" --> runner
  runner -- "HTTP, API compatible OpenAI" --> llm
```

## Applications

| App            | Rôle                                                                                    | Données     | Interface                     |
| -------------- | --------------------------------------------------------------------------------------- | ----------- | ----------------------------- |
| `gateway`      | point d'entrée unique : validation, vérification du JWT, composition recettes + auteurs | aucune      | REST, Swagger sur `/docs`     |
| `user`         | comptes, mots de passe (argon2id), signature des JWT                                    | `user-db`   | gRPC                          |
| `recipe`       | recettes et statut d'enrichissement                                                     | `recipe-db` | gRPC                          |
| `enricher`     | transforme une recette en job LLM, puis la réponse en description                       | aucune      | événements, producteur BullMQ |
| `job-runner`   | exécute les jobs LLM, avec retries, sans rien savoir des recettes                       | aucune      | worker BullMQ                 |
| `fake-llm-api` | faux fournisseur LLM (voir [llm-provider.md](llm-provider.md))                          | aucune      | HTTP                          |
| `front`        | interface React                                                                         | aucune      | navigateur                    |

## Communication

| Mécanisme                     | Quand                                                   | Où                                                |
| ----------------------------- | ------------------------------------------------------- | ------------------------------------------------- |
| **REST**                      | l'API publique, consommée par le front                  | gateway                                           |
| **gRPC**                      | une réponse est attendue tout de suite                  | gateway vers user et recipe, enricher vers recipe |
| **Événements NATS JetStream** | un fait à diffuser aux services intéressés              | `packages/contracts/src/events.ts`                |
| **Jobs BullMQ**               | une tâche longue, exécutée une seule fois, avec retries | file `llm`, `packages/contracts/src/jobs.ts`      |

### Événements

| Sujet                | Émetteur   | Consommateur |
| -------------------- | ---------- | ------------ |
| `recipe.created`     | recipe     | enricher     |
| `enricher.llm-reply` | job-runner | enricher     |

Chaque service consomme avec un consumer durable, partagé par toutes ses instances : un événement survit à l'arrêt du service, et n'est traité que par une instance.

### File de jobs `llm`

- **Producteur** : l'enricher. Le job porte le prompt, un `correlationId` (l'id de la recette) et un `replyTo` (`enricher.llm-reply`).
- **Worker** : le job runner. Il fait 3 tentatives, avec un backoff exponentiel (options du job dans `packages/contracts/src/jobs.ts`).
- **Réponse** : publiée sur le sujet `replyTo`, avec le `correlationId` du job : `done` et le texte, ou `failed` et la raison après la dernière tentative.

Le job runner est **générique** : il ne connaît ni les recettes ni ses producteurs. Un nouveau service qui veut le LLM déclare son propre sujet de réponse dans `events.ts` (un `LlmReply`), puis dépose ses jobs avec ce `replyTo` ; il ne reçoit que ses réponses.

### Le retour vers la recette

L'enricher écrit la description par la méthode gRPC interne `SetDescription` du recipe service, que la gateway n'expose pas. Le recipe service ne connaît pas l'enricher : il publie `recipe.created`, et expose une API.

## Données

**Une base par service qui stocke des données** : chaque service a sa propre instance MongoDB, et aucun autre service ne s'y connecte. Les données d'un autre service s'obtiennent par son API (la gateway compose recettes et auteurs) ou par les événements (l'enricher reçoit le contenu de la recette dans `recipe.created`).

| Base        | Collection | Index          |
| ----------- | ---------- | -------------- |
| `user-db`   | `users`    | `email` unique |
| `recipe-db` | `recipes`  | `ownerId`      |

## Authentification

1. Le user service vérifie le mot de passe et signe un **JWT HS256** avec `JWT_SECRET`. Les claims portent `sub`, `email` et `name`.
2. Le front l'envoie dans `Authorization: Bearer <token>`.
3. La gateway vérifie la signature et l'expiration avec **le même secret**, sans appeler le user service : la vérification est sans état.
4. L'identité part vers les services dans la metadata gRPC `x-user-id`.
