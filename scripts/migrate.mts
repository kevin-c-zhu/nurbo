// Applies the SQL files in db/migrations to the database in name order,
// skipping those already applied. Run it with `npm run db:migrate`.
//
// It connects with DATABASE_URL_UNPOOLED, Neon's direct connection, because
// schema changes shouldn't go through the connection pooler.
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const migrationsDirectory = new URL("../db/migrations/", import.meta.url);

const connectionString = process.env.DATABASE_URL_UNPOOLED;
if (!connectionString) {
  console.error(
    "Missing DATABASE_URL_UNPOOLED. Run `npx neon@latest env pull` to add it to .env.local.",
  );
  process.exit(1);
}

// Keeps the certificate check; see withVerifiedSsl in lib/db.ts.
const client = new pg.Client({
  connectionString: connectionString.replace(/([?&]sslmode=)require\b/, "$1verify-full"),
});
await client.connect();

try {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY,
      applied_at timestamptz NOT NULL DEFAULT now()
    )
  `);

  const { rows } = await client.query<{ name: string }>("SELECT name FROM schema_migrations");
  const applied = new Set(rows.map((row) => row.name));
  const pending = (await readdir(migrationsDirectory))
    .filter((file) => file.endsWith(".sql") && !applied.has(file))
    .sort();

  for (const file of pending) {
    const sql = await readFile(new URL(file, migrationsDirectory), "utf8");
    // A migration and its record are saved together, or not at all.
    await client.query("BEGIN");
    try {
      await client.query(sql);
      await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [file]);
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    }
    console.log(`Applied ${file}`);
  }

  console.log(pending.length ? `Applied ${pending.length} migration(s).` : "Database is up to date.");
} finally {
  await client.end();
}
