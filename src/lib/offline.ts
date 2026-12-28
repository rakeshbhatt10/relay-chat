import Dexie, { type EntityTable } from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { useEffect, useSyncExternalStore } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { acknowledge, request, RequestError } from "./client";
import type { Entry, Send } from "./model";

type Draft = { key: string; text: string };
export type Pending = Send & {
  owner: string;
  channelId: string;
  created: number;
  attempts: number;
  next: number;
  state: "queued" | "sending" | "failed";
};
const local = new Dexie("relay-chat") as Dexie & {
  drafts: EntityTable<Draft, "key">;
  outbox: EntityTable<Pending, "clientId">;
};
local
  .version(1)
  .stores({ drafts: "key", outbox: "clientId,owner,[owner+channelId]" });
export const drafts = local.drafts;
export const retry = (clientId: string) =>
  local.outbox.update(clientId, { next: 0, attempts: 0, state: "queued" });
export const discard = (clientId: string) => local.outbox.delete(clientId);
export function usePending(owner: string, channelId: string) {
  return useLiveQuery(
    () => local.outbox.where({ owner, channelId }).sortBy("created"),
    [owner, channelId],
    [],
  );
}

export async function enqueue(owner: string, channelId: string, message: Send) {
  await local.transaction("rw", local.outbox, local.drafts, async () => {
    await local.outbox.add({
      ...message,
      owner,
      channelId,
      created: Date.now(),
      attempts: 0,
      next: 0,
      state: "queued",
    });
    await local.drafts.delete(owner + ":" + channelId);
  });
}
function subscribe(fn: () => void) {
  window.addEventListener("online", fn);
  window.addEventListener("offline", fn);
  return () => {
    window.removeEventListener("online", fn);
    window.removeEventListener("offline", fn);
  };
}
async function submit(row: Pending, client: QueryClient) {
  const { owner, clientId, content, channelId, kind } = row;
  // A timed lease allows another tab to recover an interrupted send.
  const claimed = await local.transaction("rw", local.outbox, async () => {
    const current = await local.outbox.get(clientId);
    if (!current || current.state === "failed" || current.next > Date.now())
      return false;
    await local.outbox.update(clientId, {
      state: "sending",
      next: Date.now() + 20000,
    });
    return true;
  });
  if (!claimed) return;
  try {
    const saved = await request<Entry>(
      "/api/channels/" + channelId,
      owner,
      "POST",
      { clientId, kind, content },
    );
    acknowledge(client, owner, saved);
    await local.outbox.delete(clientId);
  } catch (error) {
    const permanent =
      error instanceof RequestError &&
      error.status < 500 &&
      ![401, 408, 429].includes(error.status);
    const attempts = row.attempts + 1;
    await local.outbox.update(clientId, {
      attempts,
      state: permanent || attempts >= 6 ? "failed" : "queued",
      next: Date.now() + Math.min(30000, 1000 * 2 ** (attempts - 1)),
    });
  }
}
export function useOutbox(owner: string) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  const client = useQueryClient();
  const rows = useLiveQuery(
    () => local.outbox.where("owner").equals(owner).sortBy("created"),
    [owner],
  );
  useEffect(() => {
    if (!online || !rows?.length) return;
    const next = rows.find((row) => row.state !== "failed");
    if (!next) return;
    const timer = setTimeout(
      () => void submit(next, client),
      Math.max(0, next.next - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [online, rows, client]);
  return online;
}
