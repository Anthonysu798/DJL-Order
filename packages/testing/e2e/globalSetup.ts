// Once per run: a fresh stack, and the support person's authenticator set up from scratch by adminConsole.e2e.ts.
import pg from "pg";
import { freshStack } from "./localStack.ts";

export default async function globalSetup(): Promise<void> {
  await freshStack(); // also refuses any database that is not local
  const client = new pg.Client({ connectionString: process.env["DATABASE_URL"] ?? "postgres://maple:maple@localhost:54320/maple" });
  await client.connect();
  try {
    await client.query("DELETE FROM admin_totp USING users u WHERE u.id = admin_totp.user_id AND u.email = 'support@test.maple'");
  } finally {
    await client.end();
  }
}
