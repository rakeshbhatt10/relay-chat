# Relay development

Use the pnpm version in package.json. The local seed command, ports and test commands are in [README.md](README.md).

- For changes to chat delivery, check [the sync protocol](docs/sync.md) and the tests in `tests/model.test.ts` and `e2e/chat.spec.ts`.
- A server acknowledgment and a history cursor have different meanings. Only a completed history read advances the cursor.
- The demo uses fictional accounts. Generated credentials belong in the local, ignored `.env`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
