import assert from "node:assert/strict";
import test from "node:test";
import {
  compose,
  mergeEntries,
  mergeChanges,
  pageSchema,
  sendSchema,
  type Entry,
} from "../src/lib/model";

test("task commands are explicit and preserve plain messages", () => {
  assert.deepEqual(compose(" /create-task  Check the crop "), {
    kind: "task",
    content: "Check the crop",
  });
  assert.deepEqual(compose("/task Schedule review"), {
    kind: "task",
    content: "Schedule review",
  });
  assert.deepEqual(compose("/taskboard"), {
    kind: "message",
    content: "/taskboard",
  });
});
test("clients cannot choose the sender, order or a blank task", () => {
  const valid = {
    kind: "message",
    content: "Hi",
    clientId: crypto.randomUUID(),
  };
  assert.ok(sendSchema.safeParse(valid).success);
  for (const extra of [
    { sequence: 2 },
    { senderId: "maya" },
    { content: "  " },
    { clientId: "bad" },
    { kind: "task", content: "a".repeat(181) },
  ]) {
    assert.equal(sendSchema.safeParse({ ...valid, ...extra }).success, false);
  }
});
test("pagination rejects ambiguous or oversized requests", () => {
  assert.ok(pageSchema.safeParse({ before: "12" }).success);
  for (const page of [
    { before: "1", after: "0" },
    { limit: 101 },
    { limit: 0 },
    { after: -1 },
  ])
    assert.equal(pageSchema.safeParse(page).success, false);
});
function row(sequence: number, revision: number): Entry {
  return {
    id: "id-" + sequence,
    clientId: "client-" + sequence,
    senderId: "one",
    kind: "task",
    channelId: "test",
    content: "Task",
    sequence,
    revision,
    done: revision > 5,
    reactions: {},
    file: null,
    createdAt: "2026-01-01",
  };
}
test("a late page or acknowledgment cannot duplicate or roll back an updated task", () => {
  const result = mergeEntries(
    [row(2, 8), row(4, 4)],
    [row(1, 1), row(2, 2), row(3, 3), row(4, 9)],
  );
  assert.deepEqual(
    result.map((r) => r.revision),
    [1, 8, 3, 9],
  );
  assert.ok(result[1].done);
});

test("a fast POST in an empty room cannot hide a concurrent first message", () => {
  const state = { rows: [row(2, 2)], cursor: 0, more: false };
  const delta = [row(1, 1), row(2, 2)];
  const synced = mergeChanges(state, delta, 2);
  assert.deepEqual(
    synced.rows.map((r) => r.sequence),
    [1, 2],
  );
  assert.equal(synced.cursor, 2);
  const window = mergeChanges({ ...state, more: true }, delta, 2);
  assert.deepEqual(
    window.rows.map((r) => r.sequence),
    [2],
  );
});
