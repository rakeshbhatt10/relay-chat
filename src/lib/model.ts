import { z } from "zod";

export const emoji = ["🙌", "🔥", "❤️", "👍", "👀", "🎉"] as const;
export type Reactions = Partial<Record<(typeof emoji)[number], string[]>>;
export const channelId = z.string().regex(/^[a-z0-9-]{1,64}$/);
const position = z.coerce.number().int().nonnegative().max(2147483647);
export const pageSchema = z
  .object({
    before: position.optional(),
    after: position.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .refine(({ before, after }) => before == null || after == null);
export const sendSchema = z
  .object({
    clientId: z.uuid(),
    content: z.string().trim().min(1).max(2000),
    kind: z.enum(["message", "task"]),
  })
  .strict()
  .refine((row) => row.kind !== "task" || row.content.length <= 180);
export type Send = z.infer<typeof sendSchema>;
export const changeSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("read"), sequence: position }),
  z.object({ action: z.literal("task"), id: z.uuid(), done: z.boolean() }),
  z.object({
    action: z.literal("react"),
    id: z.uuid(),
    emoji: z.enum(emoji),
    active: z.boolean(),
  }),
]);
export type Change = z.infer<typeof changeSchema>;

export type Person = { id: string; name: string; image: string | null };
export type Member = Person & { read: number };
export type Channel = {
  id: string;
  name: string;
  topic: string;
  direct: boolean;
  members: Member[];
  sequence: number;
  unread: number;
};
export type Entry = Send & {
  id: string;
  senderId: string;
  channelId: string;
  sequence: number;
  revision: number;
  createdAt: string;
  done: boolean;
  reactions: Reactions;
  file: string | null;
};
export type Batch = { rows: Entry[]; cursor: number; more: boolean };
export type Workspace = { me: Person; channels: Channel[]; electric: boolean };

export function compose(text: string): Pick<Send, "kind" | "content"> {
  const trimmed = text.trim();
  const command = /^\/(?:task|create-task)(?:\s+|$)/;
  return command.test(trimmed)
    ? { kind: "task", content: trimmed.replace(command, "") }
    : { kind: "message", content: trimmed };
}

export function mergeEntries(previous: Entry[], incoming: Entry[]) {
  const byId = new Map(previous.map((row) => [row.id, row]));
  for (const row of incoming) {
    const old = byId.get(row.id);
    if (!old || old.revision < row.revision) byId.set(row.id, row);
  }
  return Array.from(byId.values()).sort((a, b) => a.sequence - b.sequence);
}

// In a new channel a POST acknowledgment can arrive before sequence 1.
// Only a paginated window has a lower bound that can exclude older changes.
export function mergeChanges(
  history: Batch,
  changes: Entry[],
  cursor: number,
): Batch {
  const first = history.more ? (history.rows[0]?.sequence ?? 0) : 0;
  return {
    ...history,
    cursor,
    rows: mergeEntries(
      history.rows,
      changes.filter((row) => row.sequence >= first),
    ),
  };
}
