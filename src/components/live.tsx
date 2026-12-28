import { createCollection, useLiveQuery } from "@tanstack/react-db";
import { electricCollectionOptions } from "@tanstack/electric-db-collection";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";

export default function Live({
  id,
  owner,
  cursor,
}: {
  id: string;
  owner: string;
  cursor: number;
}) {
  const client = useQueryClient();
  const [heads] = useState(() =>
    createCollection(
      electricCollectionOptions<{ id: string; revision: number }>({
        id: "heads-" + owner + "-" + id,
        getKey: (row) => row.id,
        gcTime: 1000,
        shapeOptions: {
          url: new URL("/api/channels/" + id + "/shape", window.location.origin)
            .href,
          headers: { "x-relay-user": owner },
        },
      }),
    ),
  );
  const { data } = useLiveQuery({ query: (q) => q.from({ head: heads }) });
  const revision = Number(data?.[0]?.revision);
  useEffect(() => {
    if (revision > cursor) {
      void client.invalidateQueries({ queryKey: ["history", owner, id] });
      void client.invalidateQueries({ queryKey: ["workspace"] });
    }
  }, [revision, cursor, owner, id, client]);
  return null;
}
