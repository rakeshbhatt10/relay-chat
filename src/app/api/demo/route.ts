import { auth } from "@/server/auth";
import { emailFor, profiles } from "@/lib/people";

export async function POST(request: Request) {
  const password = process.env.DEMO_PASSWORD;
  const origin = process.env.BETTER_AUTH_URL;
  if (
    !password ||
    !origin ||
    new URL(origin).hostname !== "localhost" ||
    request.headers.get("origin") !== origin ||
    request.headers.get("host") !== new URL(origin).host
  ) {
    return new Response(null, { status: 403 });
  }
  const body = await request.json().catch(() => null);
  const profile = profiles.find((p) => p.key === body?.profile);
  if (!profile) return new Response(null, { status: 400 });
  const result = await auth().api.signInEmail({
    body: { email: emailFor(profile.key), password },
    headers: request.headers,
    asResponse: true,
  });
  const headers = new Headers();
  for (const cookie of result.headers.getSetCookie())
    headers.append("Set-Cookie", cookie);
  return new Response(null, {
    headers,
    status: result.ok ? 204 : result.status,
  });
}
