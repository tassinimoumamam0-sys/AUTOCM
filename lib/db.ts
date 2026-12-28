import { createClient, type Client, type InValue } from "@libsql/client";
import fs from "node:fs";
import path from "node:path";

let client: Client | null = null;
let schemaReady: Promise<void> | null = null;

function makeClient(): Client {
  const url = process.env.TURSO_DATABASE_URL?.trim();
  if (url) {
    return createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN });
  }
  const dir = path.join(process.cwd(), ".data");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "autocm.db").replace(/\\/g, "/");
  return createClient({ url: `file:${file}` });
}

export function getDb(): Client {
  if (!client) client = makeClient();
  return client;
}

export function usingRemoteDb(): boolean {
  return Boolean(process.env.TURSO_DATABASE_URL?.trim());
}

const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  name TEXT,
  google_id TEXT,
  locale TEXT NOT NULL DEFAULT 'fr',
  timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (
  user_id TEXT PRIMARY KEY,
  brand_name TEXT NOT NULL DEFAULT '',
  avatar_asset_id TEXT,
  avatar_prompt TEXT NOT NULL DEFAULT '',
  activity TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  website TEXT NOT NULL DEFAULT '',
  audience TEXT NOT NULL DEFAULT '',
  tone TEXT NOT NULL DEFAULT 'professionnel',
  language TEXT NOT NULL DEFAULT 'fr',
  post_length TEXT NOT NULL DEFAULT 'moyen',
  emojis INTEGER NOT NULL DEFAULT 1,
  hashtags INTEGER NOT NULL DEFAULT 1,
  topics TEXT NOT NULL DEFAULT '',
  banned_words TEXT NOT NULL DEFAULT '',
  goal TEXT NOT NULL DEFAULT 'notoriete',
  mix_educational INTEGER NOT NULL DEFAULT 40,
  mix_entertaining INTEGER NOT NULL DEFAULT 20,
  mix_promotional INTEGER NOT NULL DEFAULT 25,
  mix_behind INTEGER NOT NULL DEFAULT 15,
  content_type TEXT NOT NULL DEFAULT 'both',
  posts_per_day INTEGER NOT NULL DEFAULT 20,
  auto_posts_per_day INTEGER NOT NULL DEFAULT 15,
  review_posts_per_day INTEGER NOT NULL DEFAULT 5,
  preferred_times TEXT NOT NULL DEFAULT '09:00,18:00',
  allowed_days TEXT NOT NULL DEFAULT '1,2,3,4,5,6,7',
  timezone TEXT NOT NULL DEFAULT 'Europe/Paris',
  reply_rules TEXT NOT NULL DEFAULT '',
  escalation_cases TEXT NOT NULL DEFAULT '',
  mode TEXT NOT NULL DEFAULT 'auto',
  agent_paused INTEGER NOT NULL DEFAULT 0,
  notify_email INTEGER NOT NULL DEFAULT 1,
  video_duration INTEGER NOT NULL DEFAULT 60,
  video_aspect TEXT NOT NULL DEFAULT '16:9',
  image_count INTEGER NOT NULL DEFAULT 3,
  image_style TEXT NOT NULL DEFAULT 'photorealiste',
  dry_run INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS user_api_keys (
  user_id TEXT PRIMARY KEY,
  gemini_api_key TEXT,
  pixabay_api_key TEXT,
  updated_at TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS social_accounts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  handle TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  provider TEXT NOT NULL DEFAULT 'direct',
  provider_ref TEXT,
  access_token TEXT,
  refresh_token TEXT,
  token_expires_at TEXT,
  metadata TEXT,
  connected_at TEXT NOT NULL,
  UNIQUE (user_id, platform)
);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  content TEXT NOT NULL,
  image_url TEXT,
  platforms TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  origin TEXT NOT NULL DEFAULT 'agent',
  needs_approval INTEGER NOT NULL DEFAULT 0,
  escalation_reason TEXT,
  provider_id TEXT,
  provider_ids TEXT,
  error TEXT,
  reach INTEGER NOT NULL DEFAULT 0,
  engagement INTEGER NOT NULL DEFAULT 0,
  demo INTEGER NOT NULL DEFAULT 0,
  carousel TEXT,
  meta TEXT,
  created_at TEXT NOT NULL,
  published_at TEXT
);
CREATE TABLE IF NOT EXISTS assets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  data_url TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS inbox_items (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT 'comment',
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  post_id TEXT,
  status TEXT NOT NULL DEFAULT 'new',
  reply TEXT,
  reason TEXT,
  provider_ref TEXT,
  created_at TEXT NOT NULL,
  handled_at TEXT
);
CREATE TABLE IF NOT EXISTS activity_log (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  level TEXT NOT NULL DEFAULT 'info',
  message TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_user_date ON posts (user_id, scheduled_at);
CREATE INDEX IF NOT EXISTS idx_inbox_user ON inbox_items (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_log_user ON activity_log (user_id, created_at);
CREATE INDEX IF NOT EXISTS idx_assets_user ON assets (user_id, created_at);
CREATE TABLE IF NOT EXISTS webhook_events (
  id TEXT PRIMARY KEY,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS agent_jobs (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  payload TEXT,
  result TEXT,
  error TEXT,
  run_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON agent_jobs (status, run_at);
CREATE INDEX IF NOT EXISTS idx_jobs_user ON agent_jobs (user_id, created_at);
`;

async function addColumnIfMissing(
  db: Client,
  table: string,
  column: string,
  definition: string,
): Promise<void> {
  const info = await db.execute(`PRAGMA table_info(${table})`);
  if (!info.rows.some((row) => row.name === column)) {
    await db.execute(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

async function init(): Promise<void> {
  const db = getDb();
  await db.execute("PRAGMA foreign_keys = ON");
  for (const statement of SCHEMA.split(";")) {
    const sql = statement.trim();
    if (sql) await db.execute(sql);
  }
  await addColumnIfMissing(db, "inbox_items", "provider_ref", "TEXT");
  await addColumnIfMissing(db, "posts", "provider_ids", "TEXT");
  await addColumnIfMissing(db, "social_accounts", "access_token", "TEXT");
  await addColumnIfMissing(db, "social_accounts", "refresh_token", "TEXT");
  await addColumnIfMissing(db, "social_accounts", "token_expires_at", "TEXT");
  await addColumnIfMissing(db, "social_accounts", "metadata", "TEXT");
  await addColumnIfMissing(db, "social_accounts", "provider", "TEXT NOT NULL DEFAULT 'direct'");
  await addColumnIfMissing(db, "settings", "avatar_asset_id", "TEXT");
  await addColumnIfMissing(db, "settings", "avatar_prompt", "TEXT NOT NULL DEFAULT ''");
  await addColumnIfMissing(db, "settings", "video_duration", "INTEGER NOT NULL DEFAULT 60");
  await addColumnIfMissing(db, "settings", "video_aspect", "TEXT NOT NULL DEFAULT '16:9'");
  await addColumnIfMissing(db, "settings", "image_count", "INTEGER NOT NULL DEFAULT 3");
  await addColumnIfMissing(db, "settings", "image_style", "TEXT NOT NULL DEFAULT 'photorealiste'");
  await addColumnIfMissing(db, "settings", "dry_run", "INTEGER NOT NULL DEFAULT 0");
  await addColumnIfMissing(db, "settings", "auto_posts_per_day", "INTEGER NOT NULL DEFAULT 15");
  await addColumnIfMissing(db, "settings", "review_posts_per_day", "INTEGER NOT NULL DEFAULT 5");
  await addColumnIfMissing(db, "posts", "carousel", "TEXT");
  await addColumnIfMissing(db, "posts", "carousel", "TEXT");
  await addColumnIfMissing(db, "posts", "meta", "TEXT");
}

export function ensureSchema(): Promise<void> {
  if (!schemaReady) {
    schemaReady = init().catch((error) => {
      schemaReady = null;
      throw error;
    });
  }
  return schemaReady;
}

export async function q<T = Record<string, unknown>>(
  sql: string,
  args: InValue[] = [],
): Promise<T[]> {
  await ensureSchema();
  const result = await getDb().execute({ sql, args });
  return result.rows as unknown as T[];
}

export async function run(sql: string, args: InValue[] = []): Promise<number> {
  await ensureSchema();
  const result = await getDb().execute({ sql, args });
  return result.rowsAffected;
}

export function uid(): string {
  return crypto.randomUUID();
}

export function nowIso(): string {
  return new Date().toISOString();
}
