import "dotenv/config";
import { test, expect, type Page } from "@playwright/test";
import { eq, inArray } from "drizzle-orm";
import { db, pool } from "../src/server/db";
import { channels, members, user } from "../src/server/schema";
import { emailFor } from "../src/lib/people";
import type { Batch, Entry } from "../src/lib/model";

const id = "test-" + crypto.randomUUID().slice(0, 8);
const endpoint = "/api/channels/" + id;
const headers = { origin: "http://localhost:3210" };
test.beforeAll(async () => {
  const url = new URL(process.env.DATABASE_URL!);
  if (url.host !== "127.0.0.1:55471" || url.pathname !== "/relay")
    throw new Error("Tests use only the bundled local sample database");
  const people = await db
    .select()
    .from(user)
    .where(inArray(user.email, [emailFor("maya"), emailFor("leo")]));
  expect(people).toHaveLength(2);
  await db
    .insert(channels)
    .values({ id, name: id, topic: "Temporary browser test" });
  await db
    .insert(members)
    .values(people.map((p) => ({ userId: p.id, channelId: id })));
});
test.afterAll(async () => {
  if (process.env.DATABASE_URL?.includes("@127.0.0.1:55471/relay"))
    await db.delete(channels).where(eq(channels.id, id));
  await pool.end();
});

async function join(page: Page, person: string) {
  await page.goto("/");
  await page.getByRole("button", { name: person }).click();
  await expect(
    page.getByRole("heading", { name: "launch-room" }),
  ).toBeVisible();
  await page.getByRole("button", { name: id }).click();
  await expect(page.getByRole("heading", { name: id })).toBeVisible();
  await expect(page.getByLabel("Message", { exact: true })).toBeEnabled();
}
async function send(page: Page, text: string) {
  const input = page.getByLabel("Message", { exact: true });
  await input.fill(text);
  await input.press("Enter");
  await expect(input).toHaveValue("");
}

test("a task syncs between two members, reactions and read positions follow", async ({
  page,
  browser,
}) => {
  const peer = await browser.newPage();
  try {
    await join(page, "Maya Chen");
    await join(peer, "Leo Costa");
    const title = "Pack the trail maps";
    await send(page, "/task " + title);
    const task = peer
      .getByRole("article")
      .getByRole("checkbox", { name: title });
    await expect(task).toBeVisible({ timeout: 9000 });
    await task.click();
    const article = page.getByRole("article").filter({ hasText: title });
    await expect(article.getByRole("checkbox")).toBeChecked({ timeout: 9000 });
    await article.hover();
    await article.getByLabel("Add reaction").click();
    await page.getByRole("button", { name: "🎉", exact: true }).click();
    await expect(
      peer.getByRole("article").getByRole("button", { name: /🎉/ }),
    ).toBeVisible({ timeout: 9000 });
    await expect(article.getByLabel("Read by a teammate")).toBeVisible({
      timeout: 10000,
    });
  } finally {
    await peer.close();
  }
});

test("drafts survive reload, queued messages survive tab closure and a lost ACK", async ({
  page,
  context,
}) => {
  await join(page, "Maya Chen");
  await page.getByLabel("Message", { exact: true }).fill("Draft for later");
  await page.reload();
  await page.getByRole("button", { name: id }).click();
  await expect(page.getByLabel("Message", { exact: true })).toHaveValue(
    "Draft for later",
  );
  const message = "Offline once " + crypto.randomUUID();
  await context.setOffline(true);
  await send(page, message);
  await expect(page.getByText("Queued", { exact: true })).toBeVisible();
  await page.close();
  await context.setOffline(false);
  const reopened = await context.newPage();
  let attempts = 0;
  await reopened.route("**" + endpoint, async (route) => {
    if (route.request().method() === "POST" && ++attempts === 1) {
      const response = await route.fetch();
      expect(response.ok()).toBeTruthy();
      await route.abort("failed");
    } else await route.continue();
  });
  await reopened.goto("/");
  await reopened.getByRole("button", { name: id }).click();
  await expect.poll(() => attempts, { timeout: 12000 }).toBe(2);
  await expect(reopened.getByText(message, { exact: true })).toHaveCount(1);
  const pageData: Batch = await (await reopened.request.get(endpoint)).json();
  expect(pageData.rows.filter((r) => r.content === message)).toHaveLength(1);
});

test("API enforces membership, ordering, idempotency and incremental history", async ({
  request,
}) => {
  expect((await request.get(endpoint)).status()).toBe(401);
  const login = async (profile: string) =>
    expect(
      (await request.post("/api/demo", { headers, data: { profile } })).ok(),
    ).toBeTruthy();
  await login("nina");
  for (const suffix of ["", "/shape?offset=-1", "/details"])
    expect((await request.get(endpoint + suffix)).status()).toBe(403);
  await login("leo");
  if (process.env.ELECTRIC_URL) {
    const shape = await request.get(
      endpoint + "/shape?offset=-1&table=user&where=true",
    );
    expect(shape.ok()).toBeTruthy();
    const payload = await shape.text();
    expect(payload).toContain(id);
    expect(payload).not.toContain("@relay.example");
  }
  const body = {
    clientId: crypto.randomUUID(),
    kind: "message",
    content: "Test idempotency",
  };
  const post = (data: object) => request.post(endpoint, { headers, data });
  const results = await Promise.all([post(body), post(body)]);
  expect(results.every((r) => r.ok())).toBeTruthy();
  const a: Entry = await results[0].json(),
    b: Entry = await results[1].json();
  expect(a.id).toBe(b.id);
  expect((await post({ ...body, content: "Different" })).status()).toBe(409);
  expect((await post({ ...body, senderId: "fake" })).status()).toBe(400);
  const get = async (suffix: string): Promise<Batch> =>
    (await request.get(endpoint + suffix)).json();
  const first = await get("");
  await Promise.all(
    Array.from({ length: 4 }, (_, i) =>
      post({ ...body, content: "Burst " + i, clientId: crypto.randomUUID() }),
    ),
  );
  const delta = await get("?after=" + first.cursor + "&limit=2");
  expect(delta.more).toBeTruthy();
  const rest = await get("?after=" + delta.cursor);
  expect([...delta.rows, ...rest.rows].map((r) => r.sequence)).toEqual(
    [1, 2, 3, 4].map((i) => i + a.sequence),
  );
  const older = await get("?before=" + (a.sequence + 1) + "&limit=1");
  expect(older.rows[0].id).toBe(a.id);
  const mutation = await request.patch(endpoint, {
    headers,
    data: { action: "react", id: a.id, emoji: "🔥", active: true },
  });
  expect(mutation.ok()).toBeTruthy();
  expect((await get("?after=" + rest.cursor)).rows[0].id).toBe(a.id);
});

test("mobile opens on the newest message and loads earlier history", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Sam Rivera" }).click();
  await expect(page.getByText(/nearly there/)).toBeInViewport({ ratio: 0.98 });
  await page.getByLabel("Open conversations").click();
  await page.getByRole("button", { name: "engineering" }).click();
  await expect(page.getByText(/freeze changes/)).toBeInViewport();
  await expect(page.getByText("Latest", { exact: true })).toHaveCount(0);
  await page.locator(".history").hover();
  await page.mouse.wheel(0, -5000);
  await expect(page.getByText("Load older messages")).toBeInViewport();
  const loaded = page.waitForResponse((r) =>
    r.url().includes("engineering?before="),
  );
  await page.getByText("Load older messages").click();
  await loaded;
  await page.mouse.wheel(0, -5000);
  await expect(
    page.getByText("Preview build 1 · Smoke checks passed."),
  ).toBeVisible();
  await page.getByLabel("Open conversations").click();
  await page.getByLabel("Sign out").click();
  await expect(page.getByText("Join the studio")).toBeVisible();
});
