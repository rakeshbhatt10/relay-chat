import { and, eq } from "drizzle-orm";
import { ZodError } from "zod";
import { channelId } from "@/lib/model";
import { auth } from "./auth";
import { db } from "./db";
import { members } from "./schema";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function json(value: unknown, status = 200) {
  return Response.json(value, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export async function handle(fn: () => Promise<Response>) {
  try {
    return await fn();
  } catch (e) {
    if (
      e instanceof Error &&
      ["AbortError", "ResponseAborted"].includes(e.name)
    )
      return new Response(null, { status: 499 });
    if (e instanceof ZodError || e instanceof SyntaxError)
      return json({ error: "Invalid request" }, 400);
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(
      "Relay request failed",
      e instanceof Error ? e.name : "unknown",
    );
    return json({ error: "Service unavailable" }, 503);
  }
}
export async function viewer(req: Request) {
  if (
    req.method !== "GET" &&
    (req.headers.get("origin") !== process.env.BETTER_AUTH_URL ||
      req.headers.get("content-type")?.split(";")[0] !== "application/json")
  ) {
    throw new HttpError(403, "Invalid origin or content type");
  }
  const session = await auth().api.getSession({ headers: req.headers });
  if (!session) throw new HttpError(401, "Sign in to continue");
  // A different tab may have switched the session cookie while this outbox was idle.
  if (
    req.headers.has("x-relay-user") &&
    req.headers.get("x-relay-user") !== session.user.id
  )
    throw new HttpError(401, "Profile changed");
  const { id, name, image } = session.user;
  return { id, name, image: image ?? null };
}
export type Context = { params: Promise<{ id: string }> };
export async function access(req: Request, ctx: Context) {
  const me = await viewer(req);
  const id = channelId.parse((await ctx.params).id);
  const [membership] = await db
    .select()
    .from(members)
    .where(and(eq(members.channelId, id), eq(members.userId, me.id)));
  if (!membership) throw new HttpError(403, "Channel unavailable");
  return { id, userId: me.id };
}
