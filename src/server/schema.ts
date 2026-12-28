import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import type { Reactions } from "../lib/model";

const timestamps = () => ({
  createdAt: timestamp("created_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const user = pgTable("user", {
  id: text().primaryKey(),
  name: text().notNull(),
  email: text().notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text(),
  ...timestamps(),
});
const owner = () =>
  text("user_id")
    .notNull()
    .references(() => user.id, { onDelete: "cascade" });
const expiry = () => timestamp("expires_at", { withTimezone: true }).notNull();
export const session = pgTable(
  "session",
  {
    id: text().primaryKey(),
    token: text().notNull().unique(),
    userId: owner(),
    expiresAt: expiry(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    ...timestamps(),
  },
  (t) => [index("session_owner").on(t.userId)],
);
export const account = pgTable(
  "account",
  {
    id: text().primaryKey(),
    userId: owner(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    password: text(),
    scope: text(),
    accessTokenExpiresAt: timestamp("access_token_expires_at", {
      withTimezone: true,
    }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", {
      withTimezone: true,
    }),
    ...timestamps(),
  },
  (t) => [
    unique().on(t.providerId, t.accountId),
    index("account_owner").on(t.userId),
  ],
);
export const verification = pgTable("verification", {
  id: text().primaryKey(),
  identifier: text().notNull(),
  value: text().notNull(),
  expiresAt: expiry(),
  ...timestamps(),
});
export const channels = pgTable("channels", {
  id: text().primaryKey(),
  name: text().notNull(),
  topic: text().notNull(),
  direct: boolean().default(false).notNull(),
  sequence: integer().default(0).notNull(),
  revision: integer().default(0).notNull(),
});
const room = () =>
  text("channel_id")
    .notNull()
    .references(() => channels.id, { onDelete: "cascade" });
export const members = pgTable(
  "channel_members",
  {
    channelId: room(),
    userId: owner(),
    read: integer().default(0).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.channelId, t.userId] }),
    index("member_channels").on(t.userId),
  ],
);
export const entries = pgTable(
  "timeline",
  {
    id: uuid().defaultRandom().primaryKey(),
    channelId: room(),
    senderId: text("sender_id")
      .notNull()
      .references(() => user.id),
    clientId: uuid("client_id").notNull(),
    sequence: integer().notNull(),
    revision: integer().notNull(),
    content: text().notNull(),
    kind: text({ enum: ["message", "task"] }).notNull(),
    createdAt: timestamp("created_at", { mode: "string", withTimezone: true })
      .defaultNow()
      .notNull(),
    done: boolean().default(false).notNull(),
    reactions: jsonb().$type<Reactions>().notNull().default({}),
    file: text(),
  },
  (t) => [
    unique().on(t.senderId, t.clientId),
    unique().on(t.channelId, t.sequence),
    index("changes").on(t.channelId, t.revision),
  ],
);
