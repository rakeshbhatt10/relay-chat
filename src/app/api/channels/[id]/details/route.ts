import { and, desc, eq, isNotNull, or } from "drizzle-orm";
import { access, handle, json, type Context } from "@/server/http";
import { db } from "@/server/db";
import { entries } from "@/server/schema";

export function GET(req: Request, ctx: Context) {
  return handle(async () => {
    const { id } = await access(req, ctx);
    const rows = await db
      .select()
      .from(entries)
      .where(
        and(
          eq(entries.channelId, id),
          or(eq(entries.kind, "task"), isNotNull(entries.file)),
        ),
      )
      .orderBy(desc(entries.sequence))
      .limit(100);
    return json(rows);
  });
}
