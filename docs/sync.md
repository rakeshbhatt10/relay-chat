# Sync protocol

Relay stores messages and tasks in one PostgreSQL timeline. Each channel has two counters. A new entry advances both its **sequence**, which sets display order, and the channel **revision**, which drives synchronization. Changing a task or a reaction advances only the revision. A new reaction on entry 3 can therefore reach a client already displaying entry 500.

```mermaid
sequenceDiagram
  participant A as Maya
  participant Q as IndexedDB
  participant N as Next.js
  participant P as PostgreSQL
  participant E as Electric
  participant B as Leo
  A->>Q: Persist pending message with client UUID
  Q-->>A: Show pending entry
  A->>N: POST message
  N->>P: Lock channel, assign sequence and revision, commit
  P-->>N: Saved row
  N-->>A: Reconcile row and remove outbox item
  P-->>E: Replicated channel revision
  E-->>B: Authorized shape via Next.js
  B->>N: GET changes after local cursor
  N-->>B: Changed rows and next cursor
  B->>N: PATCH read position when viewing latest
```

## Requests

All chat endpoints use the Better Auth session cookie. Writes require same-origin JSON. The browser also sends an `x-relay-user` guard so a pending message cannot silently move to another profile when a second tab signs in. The server takes the sender from the session.

| Route                                      | Behavior                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------ |
| GET `/api/workspace`                       | List my channels, their members and read positions                                   |
| GET `/api/channels/:id`                    | Latest 30 entries, oldest first, plus a snapshot cursor                              |
| GET `/api/channels/:id?before=51&limit=25` | Page back by sequence. Keep the existing sync cursor.                                |
| GET `/api/channels/:id?after=85`           | Current versions of changed rows ordered by revision. Follow `more` until caught up. |
| GET `/api/channels/:id/shape`              | Proxy a filtered Electric shape with only the channel ID and revision                |
| GET `/api/channels/:id/details`            | Latest 100 task and file entries combined                                            |
| POST `/api/channels/:id`                   | Append a message or task. Replaying identical content returns the original entry.    |
| PATCH `/api/channels/:id`                  | Set a reaction, task state or member read position                                   |

From a signed-in browser, this example exercises the API directly. Network retries should reuse the same body, including its UUID.

```js
const endpoint = "/api/channels/launch-room";
const body = JSON.stringify({
  clientId: crypto.randomUUID(),
  kind: "task",
  content: "Review the route map",
});
const headers = { "content-type": "application/json" };
const send = () =>
  fetch(endpoint, { method: "POST", headers, body }).then((r) => r.json());
const task = await send();
console.assert(task.id === (await send()).id);
await fetch(endpoint, {
  method: "PATCH",
  headers,
  body: JSON.stringify({ action: "task", id: task.id, done: true }),
});
```

## Reliability boundaries

- Each write locks its channel row until commit. The uniqueness constraint on sender and client UUID also covers retries across tabs. Reusing a key with another channel or payload returns 409.
- Each history response reads the channel head and rows from one repeatable-read snapshot. Only the incremental GET advances a connected client's cursor. A faster POST acknowledgment cannot skip another sender's earlier write. The client merges by server ID and retains the highest revision.
- Electric is a change signal for the active channel. The proxy checks membership and constructs the filter server-side. TanStack DB observes the small shape. A 15-second HTTP check catches missed notifications. Without Electric the interval is 2.5 seconds. The sidebar refreshes every six seconds.
- Draft keys include both user and channel. The Dexie outbox uses a 20-second send lease and a 12-second request timeout. Transient failures back off exponentially. After six attempts or a permanent rejection the sender can retry or discard. A queued item needs an open signed-in client to resume.
- Read positions advance monotonically and are clamped to the channel head. The client acknowledges the newest visible position when the document is visible and the timeline has reached its end.

This protocol synchronizes current state. It can coalesce several quick updates to the same row. Add tombstones before supporting deletion, and a separate append-only audit trail for approvals or external actions. Slash commands here only construct typed task data. A future integration should check its own permissions and persist an idempotent execution record before dispatching work.

## Code map

- [Schema](../src/server/schema.ts) and [transaction boundaries](../src/server/timeline.ts)
- [Session and membership checks](../src/server/http.ts) and [Electric proxy](../src/app/api/channels/%5Bid%5D/shape/route.ts)
- [Incremental reads](../src/lib/client.ts), [live collection](../src/components/live.tsx) and [durable outbox](../src/lib/offline.ts)
- [Browser and API scenarios](../e2e/chat.spec.ts)

Further reading includes [Electric proxy authorization](https://electric.ax/docs/sync/guides/auth), [TanStack DB Electric collections](https://tanstack.com/db/latest/docs/collections/electric-collection) and [Better Auth for Next.js](https://better-auth.com/docs/integrations/next).
