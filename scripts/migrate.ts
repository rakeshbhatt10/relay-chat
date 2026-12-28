import "dotenv/config";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { db, pool } from "../src/server/db";
if (!process.env.DATABASE_URL)
  throw new Error("Set DATABASE_URL in .env first");
migrate(db, { migrationsFolder: "drizzle" })
  .then(() => console.log("Schema up to date."))
  .finally(() => pool.end());
