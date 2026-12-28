import { eq, inArray, asc } from "drizzle-orm";
import { db } from "@/server/db";
import { channels, members, user } from "@/server/schema";
import { handle, json, viewer } from "@/server/http";

export function GET(req: Request) {
  return handle(async () => {
    const me = await viewer(req);
    const rooms = await db
      .select({ channel: channels, read: members.read })
      .from(members)
      .innerJoin(channels, eq(channels.id, members.channelId))
      .where(eq(members.userId, me.id))
      .orderBy(asc(channels.id));
    const people = await db
      .select({
        channelId: members.channelId,
        id: user.id,
        name: user.name,
        image: user.image,
        read: members.read,
      })
      .from(members)
      .innerJoin(user, eq(user.id, members.userId))
      .where(
        inArray(
          members.channelId,
          rooms.map((r) => r.channel.id),
        ),
      )
      .orderBy(asc(user.name));
    return json({
      me,
      electric: !!process.env.ELECTRIC_URL,
      channels: rooms.map(({ channel, read }) => {
        const list = people.filter((p) => p.channelId === channel.id);
        const name = channel.direct
          ? list.find((p) => p.id !== me.id)?.name
          : channel.name;
        return {
          ...channel,
          name: name ?? channel.name,
          members: list,
          unread: channel.sequence - read,
        };
      }),
    });
  });
}
