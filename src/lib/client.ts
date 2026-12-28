import { create } from "zustand";
import {
  type QueryClient,
  useQuery,
  useQueryClient,
  useMutation,
} from "@tanstack/react-query";
import { mergeEntries, type Entry, type Batch, type Change } from "./model";

export const useUI = create<{
  active: string;
  sidebar: boolean;
  details: boolean;
  search: boolean;
  go: (id: string) => void;
  toggle: (key: "sidebar" | "details" | "search", value?: boolean) => void;
}>((set) => ({
  active: "launch-room",
  sidebar: false,
  details: true,
  search: false,
  go: (active) => set({ active, sidebar: false, search: false }),
  toggle: (key, value) => set((s) => ({ [key]: value ?? !s[key] })),
}));

export class RequestError extends Error {
  constructor(public status: number) {
    super("Request failed (" + status + ")");
  }
}
export async function request<T>(
  path: string,
  owner: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(path, {
    method,
    headers: { "x-relay-user": owner, "content-type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!response.ok) {
    if (response.status === 401) window.location.reload();
    throw new RequestError(response.status);
  }
  return response.json();
}

const key = (owner: string, id: string) => ["history", owner, id];
export function acknowledge(client: QueryClient, owner: string, row: Entry) {
  // POST can overtake an earlier write. Only a contiguous GET advances the cursor.
  client.setQueryData<Batch>(key(owner, row.channelId), (old) =>
    old && row.sequence >= (old.rows[0]?.sequence ?? 0)
      ? { ...old, rows: mergeEntries(old.rows, [row]) }
      : old,
  );
  void client.invalidateQueries({ queryKey: key(owner, row.channelId) });
  void client.invalidateQueries({ queryKey: ["workspace"] });
}

export function useTimeline(owner: string, id: string, electric: boolean) {
  const client = useQueryClient();
  const endpoint = "/api/channels/" + id;
  const queryKey = key(owner, id);
  const history = useQuery({
    queryKey,
    queryFn: async (): Promise<Batch> => {
      const initial = client.getQueryData<Batch>(queryKey);
      if (!initial) return request<Batch>(endpoint, owner);
      let cursor = initial.cursor;
      const changes: Entry[] = [];
      for (;;) {
        const batch = await request<Batch>(
          endpoint + "?after=" + cursor,
          owner,
        );
        changes.push(...batch.rows);
        cursor = batch.cursor;
        if (!batch.more) break;
      }
      const latest = client.getQueryData<Batch>(queryKey) ?? initial;
      const first = latest.rows[0]?.sequence ?? 0;
      return {
        ...latest,
        cursor,
        rows: mergeEntries(
          latest.rows,
          changes.filter((row) => row.sequence >= first),
        ),
      };
    },
    refetchInterval: electric ? 15000 : 2500,
  });
  const older = useMutation({
    mutationFn: () =>
      request<Batch>(
        endpoint + "?before=" + history.data?.rows[0].sequence,
        owner,
      ),
    onSuccess: (batch) =>
      client.setQueryData<Batch>(
        queryKey,
        (old) =>
          old && {
            ...old,
            more: batch.more,
            rows: mergeEntries(old.rows, batch.rows),
          },
      ),
  });
  const change = useMutation({
    mutationFn: (action: Exclude<Change, { action: "read" }>) =>
      request<Entry>(endpoint, owner, "PATCH", action),
    onSuccess: (row) => acknowledge(client, owner, row),
  });
  return { history, older, change };
}
