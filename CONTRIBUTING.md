# Contributing

Thank you for your interest in contributing to `readyourdiff` (`prg`).

## Prerequisites

- Node.js `>= 22`
- `pnpm` (version pinned via `packageManager` in [`package.json`](package.json))
- GitHub CLI (`gh`) for live GitHub usage (optional for running fixture-based tests)

## Setup

```bash
pnpm install --frozen-lockfile
pnpm build
```

## Workspace layout

- `packages/core` (`@prg/core`): pure domain logic (diff parsing, masking, rules, triage, reading time, guide validation, wording checks)
- `packages/cli` (`@prg/cli`): `prg` CLI, `gh` integration, local loopback HTTP server, model runners, storage
- `packages/web` (`@prg/web`): React + Vite local UI
- `rules/`: built-in triage (`default.json`) and card (`cards.json`) rule packs
- `cards/` and `cases/`: review concept cards and case notes (CC BY 4.0)
- `skills/prg-guide/SKILL.md`: agent guide-writing skill
- `scripts/`: packaging and maintenance scripts

## Checks

Run these before opening a pull request:

```bash
pnpm typecheck
pnpm test
pnpm e2e
pnpm package
```

## Design invariants

Keep these floors intact when proposing changes:

- **No verdicts or scores:** `prg` helps the reviewer understand a change; it never outputs approvals, "LGTM", "safe to merge", or percentages (enforced by `packages/core/src/guide-wording.ts` and tests).
- **Local-first privacy:** `prg` stores no source code on disk—only metadata, hashes, line numbers, card IDs, and reviewer notes.
- **No `localStorage`:** the web app keeps drafts in memory and stores only minimal per-tab state (such as the session token) in `sessionStorage` with an in-memory fallback.
- **No silent downgrades:** keep strict Zod validation and explicit error messages on malformed inputs or settings.
