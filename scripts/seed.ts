import "dotenv/config";
import { eq } from "drizzle-orm";
import { createAuth } from "../src/server/auth";
import { db, pool } from "../src/server/db";
import { user, channels, entries, members } from "../src/server/schema";
import { profiles, emailFor } from "../src/lib/people";
import type { Reactions } from "../src/lib/model";

type Line = [
  string,
  string,
  { task?: boolean; done?: boolean; file?: string; reactions?: Reactions }?,
];
type Room = {
  id: string;
  topic: string;
  lines: Line[];
  keys?: string[];
  unread?: number;
};

async function seed() {
  const password = process.env.DEMO_PASSWORD;
  if (!password || !process.env.BETTER_AUTH_SECRET || !process.env.DATABASE_URL)
    throw new Error("Missing demo settings");
  const auth = createAuth(true);
  const ids: Record<string, string> = {};
  for (const { key, name } of profiles) {
    const email = emailFor(key);
    const [existing] = await db
      .select()
      .from(user)
      .where(eq(user.email, email));
    const person =
      existing ??
      (
        await auth.api.signUpEmail({
          body: { name, email, password, image: "/people/" + key + ".svg" },
        })
      ).user;
    ids[key] = person.id;
  }
  const rooms: Room[] = [
    {
      id: "launch-room",
      topic: "Fieldwork launch · Creative, copy and release plans",
      lines: [
        ["nina", "Confirm the launch date", { task: true, done: true }],
        ["jules", "Review the welcome email", { task: true }],
        [
          "jules",
          "Here’s the final copy deck for the release.",
          { file: "launch-notes.md" },
        ],
        ["nina", "Morning, team! How’s the new cover looking for Fieldwork?"],
        [
          "sam",
          "Just finished the sunset version. I left a little more room for the title.",
          {
            file: "ridge-at-dusk.svg",
            reactions: {
              "🔥": [ids.nina, ids.leo, ids.jules],
              "❤️": [ids.maya, ids.nina],
            },
          },
        ],
        [
          "maya",
          "Love the warmer colors. Let’s use this one for the launch page.",
        ],
        [
          "leo",
          "The preview is ready. I’ll check the crop on mobile before we ship.",
          { reactions: { "🙌": [ids.sam, ids.maya] } },
        ],
        ["nina", "Check the mobile cover crop", { task: true }],
        ["jules", "I’ll update the newsletter to match. We’re nearly there!"],
      ],
    },
    {
      id: "general",
      topic: "Studio news and everyday conversation",
      lines: [
        ["nina", "Welcome to Relay! This is our shared studio space."],
        [
          "maya",
          "Tip for the team — type /task and a title in any chat to make a checklist item.",
        ],
        ["jules", "Coffee walk after our review?"],
      ],
    },
    {
      id: "design",
      topic: "Work in progress, feedback and assets",
      unread: 2,
      lines: [
        ["maya", "Let’s collect the final illustrations here."],
        ["sam", "First up, the ridge at dusk.", { file: "ridge-at-dusk.svg" }],
        ["sam", "Which part should we feature on the postcard?"],
      ],
    },
    {
      id: "engineering",
      topic: "Release notes and build updates",
      lines: [
        ...Array.from({ length: 32 }, (_, i): Line => [
          "leo",
          "Preview build " + (i + 1) + " · Smoke checks passed.",
        ]),
        ["leo", "The last build is on staging."],
        ["nina", "Thanks, Leo. Let’s freeze changes after the review."],
      ],
    },
    {
      id: "weekend",
      topic: "Hikes, playlists and off-hours adventures",
      unread: 1,
      lines: [
        ["jules", "Anyone up for the north trail on Saturday?"],
        ["sam", "Count me in. I’ll bring the camera."],
      ],
    },
  ];
  const greetings = [
    "I added the cover to our design board.",
    "Everything is green on staging.",
    "Can you join the review later?",
    "I’ll send the high-res version here.",
    "The newsletter is ready for a read.",
  ];
  for (const [i, a] of profiles.entries())
    for (const [j, b] of profiles.entries()) {
      if (i >= j) continue;
      rooms.push({
        id: "dm-" + a.key + "-" + b.key,
        keys: [a.key, b.key],
        topic: "Direct message",
        lines: [
          [b.key, greetings[j]],
          [a.key, greetings[i]],
        ],
      });
    }

  for (const { id, keys, lines, topic, unread = 0 } of rooms) {
    await db.transaction(async (tx) => {
      const [added] = await tx
        .insert(channels)
        .values({
          id,
          name: id,
          topic,
          direct: !!keys,
          sequence: lines.length,
          revision: lines.length,
        })
        .onConflictDoNothing()
        .returning();
      if (!added) return;
      await tx
        .insert(members)
        .values(
          (keys ?? Object.keys(ids)).map((key) => ({
            channelId: id,
            userId: ids[key],
            read: lines.length - unread,
          })),
        );
      await tx.insert(entries).values(
        lines.map(([key, content, opts], i) => ({
          channelId: id,
          clientId: crypto.randomUUID(),
          senderId: ids[key],
          sequence: i + 1,
          revision: i + 1,
          kind: opts?.task ? ("task" as const) : ("message" as const),
          done: opts?.done,
          reactions: opts?.reactions,
          file: opts?.file,
          content,
          createdAt: new Date(
            Date.now() - (lines.length - i) * 120000,
          ).toISOString(),
        })),
      );
    });
  }
  console.log(
    "Seeded five demo profiles, five channels and private conversations.",
  );
}
seed().finally(() => pool.end());
