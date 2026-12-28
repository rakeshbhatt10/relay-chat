import { access, handle, HttpError, type Context } from "@/server/http";

// Only the head for the authorized channel is replicated. Timeline data stays behind the paginated API.
export function GET(req: Request, ctx: Context) {
  return handle(async () => {
    const { id } = await access(req, ctx);
    if (!process.env.ELECTRIC_URL)
      throw new HttpError(404, "Electric disabled");
    const url = new URL("/v1/shape", process.env.ELECTRIC_URL);
    const query = new URL(req.url).searchParams;
    for (const key of [
      "offset",
      "handle",
      "live",
      "cursor",
      "log",
      "experimental_live_sse",
      "live_sse",
    ]) {
      if (query.has(key)) url.searchParams.set(key, query.get(key)!);
    }
    url.searchParams.set("table", "channels");
    url.searchParams.set("columns", "id,revision");
    url.searchParams.set("where", "id = $1");
    url.searchParams.set("params[1]", id);
    if (process.env.ELECTRIC_SECRET)
      url.searchParams.set("secret", process.env.ELECTRIC_SECRET);
    const result = await fetch(url, { cache: "no-store", signal: req.signal });
    const headers = new Headers({ "cache-control": "private, no-store" });
    result.headers.forEach((value, name) => {
      if (
        name.startsWith("electric-") ||
        name === "content-type" ||
        name === "retry-after"
      )
        headers.set(name, value);
    });
    return new Response(result.body, { status: result.status, headers });
  });
}
