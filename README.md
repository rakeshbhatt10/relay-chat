# Relay

A working example of team chat over HTTP. Open the sample studio in two browser profiles, send a message, and turn a conversation into a shared checklist.

![The launch room in Relay, with an illustrated cover, reactions and a task list](docs/workspace.png)

[View the mobile layout](docs/mobile.png)

## Run the sample

Use Node.js 24 LTS, Docker with Compose v2, and pnpm 12.31.0. If pnpm is missing, install the [pinned release](https://pnpm.io/installation) with `npm install --global pnpm@12.31.0`.

```sh
git clone https://github.com/rakeshbhatt10/relay-chat.git
cd relay-chat
pnpm install --frozen-lockfile
pnpm run setup
pnpm dev
```

Open [localhost:3210](http://localhost:3210) and choose **Maya Chen**. Use the exact hostname because local sign-in checks the origin. Setup generates a private `.env`, starts PostgreSQL, applies the checked-in migration, seeds five demo accounts and starts Electric. You can rerun setup without replacing existing conversations.

### Try it in two minutes

1. Open a private browser window and join as **Leo Costa**. Both sessions open in **#launch-room**. Ordinary tabs share a login.
2. Send `/task Review the mobile cover` as Maya. Check the task as Leo. Watch the card and the channel checklist update. Hover over a message to react.
3. Put Maya's open tab offline in browser developer tools, send another message, and restore the network. The queued copy reconciles with the saved message. An unsent draft also survives switching channels and reloading.
4. Press **⌘ K** or **Ctrl K** to jump to **#engineering**. Scroll up and load older messages. Open a direct conversation from the sidebar to try a two-person channel.

A single tick means the server saved a message. Two ticks mean at least one other member's visible client reached that position. Neither indicator claims that everyone read the message.

## How it works

| Concern             | Implementation                                                                                                                                     |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| App and interface   | Next.js App Router, TypeScript, Tailwind CSS, local shadcn-style Radix components, React Virtuoso                                                  |
| Identity and access | Better Auth email sessions, per-channel membership checks, Zod request validation                                                                  |
| Durable writes      | Drizzle ORM and PostgreSQL, client UUIDs and a per-channel commit order                                                                            |
| HTTP sync           | Electric replicates a channel revision through an authenticated proxy. TanStack DB observes the revision. TanStack Query fetches the changed rows. |
| Local state         | Zustand holds UI choices. Dexie stores drafts and the outbox in IndexedDB.                                                                         |

See [the sync protocol](docs/sync.md) for request examples, ordering rules and tradeoffs.

## Development

| Command                            | Purpose                                                   |
| ---------------------------------- | --------------------------------------------------------- |
| `pnpm check`                       | Lint, generate route types, type-check and run unit tests |
| `pnpm build` / `pnpm start`        | Build and serve the production bundle on localhost        |
| `pnpm db:generate`                 | Generate a migration after a schema change                |
| `pnpm db:migrate` / `pnpm db:seed` | Apply migrations or populate missing sample rooms         |
| `pnpm format`                      | Format source and documentation                           |
| `docker compose stop`              | Stop the local services and keep the database volume      |
| `docker compose start`             | Resume the local services                                 |

For browser tests, stop the dev server and run the following after setup. Playwright starts the production server. The tests create a temporary channel in the bundled local database and clean it up when finished.

```sh
pnpm exec playwright install chromium
pnpm build
pnpm test:e2e
```

GitHub Actions runs these checks on pushes and pull requests. For an existing Chrome installation, use `PW_CHANNEL=chrome pnpm test:e2e`.

### Configuration

The bundled database listens on `127.0.0.1:55471` and Electric on `127.0.0.1:51347`. Keep the generated `.env` with its matching database volume. Its credentials are randomly generated on first setup. Only placeholders in `.env.example` belong in Git.

To try PostgreSQL alone, clear `ELECTRIC_URL` in `.env`, stop Electric with `docker compose stop electric`, and restart Next.js. The active timeline then polls every 2.5 seconds. To use your own **disposable local** PostgreSQL database, prepare `.env` from the example, generate fresh secrets, set `DATABASE_URL`, and leave both Electric variables empty. Run `pnpm db:migrate`, `pnpm db:seed`, and `pnpm dev` separately.

### Scope

This is a local starter. The profile picker deliberately signs you into any seeded account on localhost. Keep it private. Before deploying, remove demo access and demo users, provision real accounts and memberships, use HTTPS, and configure production database roles, secret storage, rate limiting and backups.

The app queues new messages and tasks while open. It needs a connection for a cold start, task changes and reactions. The two sample files are public static assets. Uploads, approvals, background job execution, typing indicators and presence are future work.
