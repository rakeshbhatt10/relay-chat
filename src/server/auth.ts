import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { db } from "./db";
import * as schema from "./schema";

export function createAuth(seed = false) {
  return betterAuth({
    database: drizzleAdapter(db, { provider: "pg", schema }),
    emailAndPassword: { enabled: true, disableSignUp: !seed },
    baseURL: process.env.BETTER_AUTH_URL,
    secret: process.env.BETTER_AUTH_SECRET,
  });
}
let instance: ReturnType<typeof createAuth> | undefined;
export function auth() {
  if (
    !process.env.BETTER_AUTH_SECRET ||
    !process.env.BETTER_AUTH_URL ||
    !process.env.DATABASE_URL
  ) {
    throw new Error("Missing configuration. Run pnpm setup.");
  }
  return (instance ??= createAuth());
}
