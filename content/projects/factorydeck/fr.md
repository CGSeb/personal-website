## Contexte

Confier le développement à des agents IA, c'est vite une usine qui tourne à plusieurs : l'un construit, un autre relit, un troisième livre. Reste à savoir ce qui s'y passe : où elle bloque, pourquoi il a fallu intervenir, et combien coûte chaque étape.

FactoryDeck répond à ces questions. C'est le tableau de bord de **factorydeck-skills**, une usine logicielle qu'on installe dans ses projets : des skills d'agent qui écrivent les specs, développent les fonctionnalités à partir des issues, les relisent et les fusionnent. D'une rétrospective à l'autre, le but est qu'elle ait de moins en moins besoin de quelqu'un. La version 1.0 est sortie en novembre 2026.

## Fonctionnalités

- **Vue d'ensemble** : la santé de l'usine, les issues qui attendent une personne et leur avancement, de prêtes à fusionnées
- **Histoire d'une issue** : chaque agent, chaque verdict de revue, le score de sérénité et le moment où quelqu'un a dû intervenir
- **Statistiques** : autonomie, qualité, flux et coût dans le temps, dont la part des issues fusionnées sans intervention
- **Frictions** : erreurs d'outils, permissions refusées, arrêts bloqués et commandes en échec, pour corriger celles qui reviennent
- **Coûts** : les tokens de chaque session, de chaque issue et de chaque rôle

## Démarche

Tout reste sur sa machine. FactoryDeck lit les journaux des sessions Claude Code et Codex, ainsi que les issues et les pull requests de GitHub ou GitLab, en lecture seule. Il ne lit que les projets où l'usine est installée, et n'enregistre dans sa base ni les prompts ni les sorties des outils.

Côté technique : TypeScript de bout en bout, une interface React, un serveur Hono sur Node.js et PostgreSQL avec Drizzle. Les deux dépôts sont publiés sous licence MIT. Les skills, écrits en Markdown, fonctionnent avec les agents compatibles avec le standard Agent Skills.
