import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { config } from "dotenv";

const secret = () => randomBytes(32).toString("hex");
if (!existsSync(".env")) {
  const password = secret();
  writeFileSync(
    ".env",
    [
      "POSTGRES_PASSWORD=" + password,
      "DATABASE_URL=postgresql://relay:" + password + "@127.0.0.1:55471/relay",
      "BETTER_AUTH_URL=http://localhost:3210",
      "BETTER_AUTH_SECRET=" + secret(),
      "DEMO_PASSWORD=" + secret(),
      "ELECTRIC_URL=http://127.0.0.1:51347",
      "ELECTRIC_SECRET=" + secret(),
      "",
    ].join("\n"),
    { mode: 0o600, flag: "wx" },
  );
  console.log("Created a private .env for the local demo.");
}
config({ quiet: true });
const database = new URL(process.env.DATABASE_URL);
if (
  database.host !== "127.0.0.1:55471" ||
  database.pathname !== "/relay" ||
  !process.env.DEMO_PASSWORD
) {
  throw new Error(
    "Setup is only for the bundled local database. For manual setup see README.md.",
  );
}
const run = (cmd, ...args) => execFileSync(cmd, args, { stdio: "inherit" });
run("docker", "compose", "up", "-d", "--wait", "postgres");
run(process.execPath, "--import", "tsx", "scripts/migrate.ts");
run(process.execPath, "--import", "tsx", "scripts/seed.ts");
if (process.env.ELECTRIC_URL) run("docker", "compose", "up", "-d", "electric");
console.log("Ready. Run pnpm dev and open http://localhost:3210");
