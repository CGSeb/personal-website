## Context

Handing development to AI agents soon turns into a factory with several workers: one builds, another reviews, a third ships. What's left is knowing what goes on inside: where it stalls, why a person had to step in, and what each step costs.

FactoryDeck answers those questions. It is the dashboard of **factorydeck-skills**, a software factory you install in your projects: agent skills that write specs, build features from issues, review them and merge them. From one retrospective to the next, the goal is for it to need a person less and less. Version 1.0 came out in November 2026.

## Features

- **Overview**: the factory's health, the issues waiting for a person and their progress, from ready to merged
- **Issue story**: each agent, each review verdict, the serenity score and the moment someone had to step in
- **Stats**: autonomy, quality, flow and cost over time, including the share of issues merged without a person
- **Frictions**: tool errors, permission denials, blocked stops and failed commands, to fix the ones that come back
- **Costs**: the tokens of every session, issue and role

## Approach

Everything stays on your machine. FactoryDeck reads the Claude Code and Codex session logs, plus the issues and pull requests from GitHub or GitLab, in read-only mode. It only reads projects where the factory is installed, and stores neither prompts nor tool output in its database.

Under the hood: TypeScript end to end, a React interface, a Hono server on Node.js and PostgreSQL with Drizzle. Both repositories are MIT-licensed. The skills, written in Markdown, work with agents that support the Agent Skills standard.
