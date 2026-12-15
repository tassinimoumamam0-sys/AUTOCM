import { createClient } from "@libsql/client";
import fs from "node:fs";
const env = Object.fromEntries(fs.readFileSync(".env.local","utf8").split(/\r?\n/).filter(l=>l.includes("=")&&!l.startsWith("#")).map(l=>{const i=l.indexOf("=");return [l.slice(0,i),l.slice(i+1)];}));
const src = fs.readFileSync("lib/db.ts","utf8");
const schema = src.match(/const SCHEMA = `([\s\S]*?)`;/)[1];
const db = createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN });
for (const raw of schema.split(";")) {
  const sql = raw.trim();
  if (sql) await db.execute(sql);
}
async function addColumnIfMissing(table, column, definition) {
  const info = await db.execute(`PRAGMA table_info(${table})`);
  if (!info.rows.some((r) => r.name === column)) {
    await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}
await addColumnIfMissing("inbox_items", "provider_ref", "TEXT");
await addColumnIfMissing("posts", "provider_ids", "TEXT");
await addColumnIfMissing("social_accounts", "access_token", "TEXT");
await addColumnIfMissing("social_accounts", "refresh_token", "TEXT");
await addColumnIfMissing("social_accounts", "token_expires_at", "TEXT");
await addColumnIfMissing("social_accounts", "metadata", "TEXT");
await addColumnIfMissing("social_accounts", "provider", "TEXT NOT NULL DEFAULT 'direct'");
const t = await db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name");
console.log("tables:", t.rows.map(r => r.name).join(", "));
