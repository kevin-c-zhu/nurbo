// The app's Postgres database on Neon. DATABASE_URL is Neon's pooled
// connection string (its hostname ends in -pooler), which suits serverless
// functions that open many short-lived connections.
import { attachDatabasePool } from "@vercel/functions";
import { Pool } from "pg";

// Kept on globalThis so hot reloading in development reuses one pool instead
// of opening a new one on every edit.
const globalForDatabase = globalThis as typeof globalThis & { jetworkPool?: Pool };

// Neon's URLs ask for sslmode=require. node-postgres treats that as
// verify-full (it checks the server's certificate) but warns that its next
// major version won't. Asking for verify-full keeps the check. The migration
// script does the same.
function withVerifiedSsl(url: string): string {
  return url.replace(/([?&]sslmode=)require\b/, "$1verify-full");
}

export function getDatabase(): Pool {
  if (globalForDatabase.jetworkPool) return globalForDatabase.jetworkPool;

  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("Missing DATABASE_URL. Run `npx neon@latest env pull` to add it to .env.local.");
  }

  const pool = new Pool({ connectionString: withVerifiedSsl(connectionString) });
  // An idle connection can drop, for example when Neon suspends the database
  // after a few idle minutes. Without a listener, that error would crash the
  // server; the pool replaces the connection on the next query.
  pool.on("error", (error) => console.error("Idle database connection failed.", error));
  // On Vercel, keeps a function alive long enough to close its idle
  // connections before it's suspended. Elsewhere it does nothing.
  attachDatabasePool(pool);

  globalForDatabase.jetworkPool = pool;
  return pool;
}
