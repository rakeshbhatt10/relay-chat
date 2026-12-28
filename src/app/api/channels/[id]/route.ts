import { pageSchema, sendSchema, changeSchema } from "@/lib/model";
import { access, handle, json, type Context } from "@/server/http";
import { append, change, page } from "@/server/timeline";

export function GET(req: Request, ctx: Context) {
  return handle(async () =>
    json(
      await page(
        await access(req, ctx),
        pageSchema.parse(Object.fromEntries(new URL(req.url).searchParams)),
      ),
    ),
  );
}
export function POST(req: Request, ctx: Context) {
  return handle(async () =>
    json(
      await append(await access(req, ctx), sendSchema.parse(await req.json())),
    ),
  );
}
export function PATCH(req: Request, ctx: Context) {
  return handle(async () =>
    json(
      await change(
        await access(req, ctx),
        changeSchema.parse(await req.json()),
      ),
    ),
  );
}
