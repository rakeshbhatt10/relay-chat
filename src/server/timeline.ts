import { and, asc, desc, eq, gt, lt, sql } from "drizzle-orm";
import type { z } from "zod";
import type { Change, Send, pageSchema } from "@/lib/model";
import { db } from "./db";
import { channels, entries, members } from "./schema";
import { HttpError } from "./http";

type Scope = { id: string; userId: string };
type Transaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

// A single snapshot keeps a concurrent commit from slipping between the page and its cursor.
export function page(
  { id }: Scope,
  { before, after, limit }: z.infer<typeof pageSchema>,
) {
  return db.transaction(
    async (tx) => {
      const [head] = await tx
        .select()
        .from(channels)
        .where(eq(channels.id, id));
      const channel = eq(entries.channelId, id);
      if (after !== undefined) {
        const changes = await tx
          .select()
          .from(entries)
          .where(and(channel, gt(entries.revision, after)))
          .orderBy(asc(entries.revision))
          .limit(limit + 1);
        const rows = changes.slice(0, limit);
        return {
          rows,
          cursor:
            changes.length > limit ? rows.at(-1)!.revision : head.revision,
          more: changes.length > limit,
        };
      }
      const history = await tx
        .select()
        .from(entries)
        .where(
          and(
            channel,
            before === undefined ? undefined : lt(entries.sequence, before),
          ),
        )
        .orderBy(desc(entries.sequence))
        .limit(limit + 1);
      return {
        rows: history.slice(0, limit).reverse(),
        cursor: head.revision,
        more: history.length > limit,
      };
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
}

async function lock(tx: Transaction, id: string) {
  const [head] = await tx
    .select()
    .from(channels)
    .where(eq(channels.id, id))
    .for("update");
  return head;
}

export function append({ id, userId }: Scope, body: Send) {
  return db.transaction(async (tx) => {
    // Serialize commits per channel. A bare sequence generator can commit out of order.
    const head = await lock(tx, id);
    const sequence = head.sequence + 1,
      revision = head.revision + 1;
    const [row] = await tx
      .insert(entries)
      .values({ ...body, senderId: userId, channelId: id, sequence, revision })
      .onConflictDoNothing({ target: [entries.senderId, entries.clientId] })
      .returning();
    if (!row) {
      const [existing] = await tx
        .select()
        .from(entries)
        .where(
          and(
            eq(entries.senderId, userId),
            eq(entries.clientId, body.clientId),
          ),
        );
      if (
        existing.channelId !== id ||
        existing.content !== body.content ||
        existing.kind !== body.kind
      )
        throw new HttpError(409, "Message ID already used");
      return existing;
    }
    await tx
      .update(channels)
      .set({ sequence, revision })
      .where(eq(channels.id, id));
    return row;
  });
}

export function change({ id, userId }: Scope, input: Change) {
  return db.transaction(async (tx) => {
    const head = await lock(tx, id);
    if (input.action === "read") {
      await tx
        .update(members)
        .set({
          read: sql`greatest(${members.read}, ${Math.min(input.sequence, head.sequence)}::integer)`,
        })
        .where(and(eq(members.channelId, id), eq(members.userId, userId)));
      return { ok: true };
    }
    const [original] = await tx
      .select()
      .from(entries)
      .where(and(eq(entries.id, input.id), eq(entries.channelId, id)));
    if (!original) throw new HttpError(404, "Entry missing");
    const revision = head.revision + 1;
    const { reactions } = original;
    let done = original.done;
    if (input.action === "task") {
      if (original.kind !== "task") throw new HttpError(400, "Expected a task");
      if (done === input.done) return original;
      done = input.done;
    } else {
      const people = new Set(reactions[input.emoji]);
      if (people.has(userId) === input.active) return original;
      if (input.active) people.add(userId);
      else people.delete(userId);
      reactions[input.emoji] = [...people];
    }
    const [updated] = await tx
      .update(entries)
      .set({ revision, done, reactions })
      .where(eq(entries.id, input.id))
      .returning();
    await tx.update(channels).set({ revision }).where(eq(channels.id, id));
    return updated;
  });
}
