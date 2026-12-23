import "server-only";
import { nowIso, q, run, uid } from "./db";
import { decryptSecret, encryptSecret } from "./crypto";
import type {
  Asset,
  InboxItem,
  InboxStatus,
  LogEntry,
  Platform,
  Post,
  PostStatus,
  Settings,
  SocialAccount,
  Stats,
  User,
} from "./types";
import { localDateKey, localWeekday } from "./util";

export async function getUserById(id: string): Promise<User | null> {
  const rows = await q<User>("SELECT * FROM users WHERE id = ? LIMIT 1", [id]);
  return rows[0] ?? null;
}

export async function updateUserProfile(
  userId: string,
  name: string,
  timezone: string,
): Promise<void> {
  await run("UPDATE users SET name = ?, timezone = ? WHERE id = ?", [name || null, timezone, userId]);
  await run("UPDATE settings SET timezone = ? WHERE user_id = ?", [timezone, userId]);
}

export async function getSettings(userId: string): Promise<Settings | null> {
  const rows = await q<Settings>("SELECT * FROM settings WHERE user_id = ? LIMIT 1", [userId]);
  return rows[0] ?? null;
}

export type SettingsInput = Omit<Settings, "user_id" | "updated_at">;

export async function saveSettings(userId: string, input: SettingsInput): Promise<void> {
  await run(
    `INSERT INTO settings (
      user_id, brand_name, avatar_asset_id, avatar_prompt, activity, description, website, audience, tone, language, post_length,
      emojis, hashtags, topics, banned_words, goal, mix_educational, mix_entertaining,
      mix_promotional, mix_behind, content_type, posts_per_day, auto_posts_per_day, review_posts_per_day,
      preferred_times, allowed_days,
      timezone, reply_rules, escalation_cases, mode, agent_paused, notify_email,
      video_duration, video_aspect, image_count, image_style, dry_run, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      brand_name = excluded.brand_name, avatar_asset_id = excluded.avatar_asset_id,
      avatar_prompt = excluded.avatar_prompt, activity = excluded.activity, description = excluded.description,
      website = excluded.website, audience = excluded.audience, tone = excluded.tone,
      language = excluded.language, post_length = excluded.post_length, emojis = excluded.emojis,
      hashtags = excluded.hashtags, topics = excluded.topics, banned_words = excluded.banned_words,
      goal = excluded.goal, mix_educational = excluded.mix_educational,
      mix_entertaining = excluded.mix_entertaining, mix_promotional = excluded.mix_promotional,
      mix_behind = excluded.mix_behind, content_type = excluded.content_type,
      posts_per_day = excluded.posts_per_day, auto_posts_per_day = excluded.auto_posts_per_day,
      review_posts_per_day = excluded.review_posts_per_day,
      preferred_times = excluded.preferred_times,
      allowed_days = excluded.allowed_days, timezone = excluded.timezone,
      reply_rules = excluded.reply_rules, escalation_cases = excluded.escalation_cases,
      mode = excluded.mode, agent_paused = excluded.agent_paused,
      notify_email = excluded.notify_email, video_duration = excluded.video_duration,
      video_aspect = excluded.video_aspect, image_count = excluded.image_count,
      image_style = excluded.image_style, dry_run = excluded.dry_run,
      updated_at = excluded.updated_at`,
    [
      userId,
      input.brand_name,
      input.avatar_asset_id ?? null,
      input.avatar_prompt ?? "",
      input.activity,
      input.description,
      input.website,
      input.audience,
      input.tone,
      input.language,
      input.post_length,
      input.emojis,
      input.hashtags,
      input.topics,
      input.banned_words,
      input.goal,
      input.mix_educational,
      input.mix_entertaining,
      input.mix_promotional,
      input.mix_behind,
      input.content_type,
      input.posts_per_day,
      input.auto_posts_per_day,
      input.review_posts_per_day,
      input.preferred_times,
      input.allowed_days,
      input.timezone,
      input.reply_rules,
      input.escalation_cases,
      input.mode,
      input.agent_paused,
      input.notify_email,
      input.video_duration,
      input.video_aspect,
      input.image_count,
      input.image_style,
      input.dry_run,
      nowIso(),
    ],
  );
}

export type ApiKeyUpdate = { gemini?: string | null; pixabay?: string | null };

/** Lit les clés API personnelles d'un utilisateur (déchiffrées, côté serveur uniquement). */
export async function getUserApiKeys(userId: string): Promise<{ gemini: string; pixabay: string }> {
  const rows = await q<{ gemini_api_key: string | null; pixabay_api_key: string | null }>(
    "SELECT gemini_api_key, pixabay_api_key FROM user_api_keys WHERE user_id = ? LIMIT 1",
    [userId],
  );
  const row = rows[0];
  return {
    gemini: row?.gemini_api_key ? decryptSecret(row.gemini_api_key) : "",
    pixabay: row?.pixabay_api_key ? decryptSecret(row.pixabay_api_key) : "",
  };
}

/**
 * Enregistre les clés API personnelles, chiffrées (AES-256-GCM).
 * `undefined` conserve la clé existante, `null` la supprime.
 */
export async function saveUserApiKeys(userId: string, update: ApiKeyUpdate): Promise<void> {
  const current = await getUserApiKeys(userId);
  const nextGemini = update.gemini === undefined ? current.gemini : (update.gemini ?? "");
  const nextPixabay = update.pixabay === undefined ? current.pixabay : (update.pixabay ?? "");
  await run(
    `INSERT INTO user_api_keys (user_id, gemini_api_key, pixabay_api_key, updated_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET gemini_api_key = excluded.gemini_api_key,
       pixabay_api_key = excluded.pixabay_api_key, updated_at = excluded.updated_at`,
    [
      userId,
      nextGemini ? encryptSecret(nextGemini) : null,
      nextPixabay ? encryptSecret(nextPixabay) : null,
      nowIso(),
    ],
  );
}

export async function setAgentPaused(userId: string, paused: boolean): Promise<void> {
  await run("UPDATE settings SET agent_paused = ?, updated_at = ? WHERE user_id = ?", [
    paused ? 1 : 0,
    nowIso(),
    userId,
  ]);
}

function hydrateAccount(row: SocialAccount): SocialAccount {
  return {
    ...row,
    access_token: row.access_token ? decryptSecret(row.access_token) || null : null,
    refresh_token: row.refresh_token ? decryptSecret(row.refresh_token) || null : null,
  };
}

export async function getAccounts(userId: string): Promise<SocialAccount[]> {
  const rows = await q<SocialAccount>(
    "SELECT * FROM social_accounts WHERE user_id = ? ORDER BY connected_at ASC",
    [userId],
  );
  return rows.map(hydrateAccount);
}

export async function getActiveAccounts(userId: string): Promise<SocialAccount[]> {
  const rows = await q<SocialAccount>(
    "SELECT * FROM social_accounts WHERE user_id = ? AND active = 1 ORDER BY connected_at ASC",
    [userId],
  );
  return rows.map(hydrateAccount);
}

export async function getAccount(userId: string, platform: Platform): Promise<SocialAccount | null> {
  const rows = await q<SocialAccount>(
    "SELECT * FROM social_accounts WHERE user_id = ? AND platform = ? LIMIT 1",
    [userId, platform],
  );
  return rows[0] ? hydrateAccount(rows[0]) : null;
}

export type ConnectAccountInput = {
  userId: string;
  platform: Platform;
  handle: string;
  providerRef: string;
  accessToken: string;
  refreshToken?: string | null;
  tokenExpiresAt?: string | null;
  metadata?: Record<string, unknown> | null;
};

/** Enregistre un compte lié par OAuth direct. Les jetons sont chiffrés avant stockage. */
export async function connectAccount(input: ConnectAccountInput): Promise<void> {
  await run(
    `INSERT INTO social_accounts (id, user_id, platform, handle, active, provider, provider_ref,
       access_token, refresh_token, token_expires_at, metadata, connected_at)
     VALUES (?, ?, ?, ?, 1, 'direct', ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, platform) DO UPDATE SET handle = excluded.handle,
       provider_ref = excluded.provider_ref, provider = 'direct',
       access_token = excluded.access_token,
       refresh_token = COALESCE(excluded.refresh_token, social_accounts.refresh_token),
       token_expires_at = excluded.token_expires_at, metadata = excluded.metadata,
       connected_at = excluded.connected_at`,
    [
      uid(),
      input.userId,
      input.platform,
      input.handle || null,
      input.providerRef,
      encryptSecret(input.accessToken),
      input.refreshToken ? encryptSecret(input.refreshToken) : null,
      input.tokenExpiresAt ?? null,
      input.metadata ? JSON.stringify(input.metadata) : null,
      nowIso(),
    ],
  );
}

export async function updateAccountTokens(
  userId: string,
  platform: Platform,
  tokens: { accessToken: string; refreshToken?: string | null; tokenExpiresAt?: string | null },
): Promise<void> {
  await run(
    `UPDATE social_accounts SET access_token = ?, refresh_token = COALESCE(?, refresh_token),
       token_expires_at = ? WHERE user_id = ? AND platform = ?`,
    [
      encryptSecret(tokens.accessToken),
      tokens.refreshToken ? encryptSecret(tokens.refreshToken) : null,
      tokens.tokenExpiresAt ?? null,
      userId,
      platform,
    ],
  );
}

export async function setAccountActive(
  userId: string,
  platform: Platform,
  active: boolean,
): Promise<void> {
  await run("UPDATE social_accounts SET active = ? WHERE user_id = ? AND platform = ?", [
    active ? 1 : 0,
    userId,
    platform,
  ]);
}

export async function disconnectAccount(userId: string, platform: Platform): Promise<void> {
  await run("DELETE FROM social_accounts WHERE user_id = ? AND platform = ?", [userId, platform]);
}

export async function getPostsBetween(
  userId: string,
  fromIso: string,
  toIso: string,
): Promise<Post[]> {
  return q<Post>(
    "SELECT * FROM posts WHERE user_id = ? AND scheduled_at >= ? AND scheduled_at < ? ORDER BY scheduled_at ASC",
    [userId, fromIso, toIso],
  );
}

export async function getRecentPosts(userId: string, limit = 50): Promise<Post[]> {
  return q<Post>(
    "SELECT * FROM posts WHERE user_id = ? ORDER BY scheduled_at DESC LIMIT ?",
    [userId, limit],
  );
}

export async function getPost(userId: string, id: string): Promise<Post | null> {
  const rows = await q<Post>("SELECT * FROM posts WHERE id = ? AND user_id = ? LIMIT 1", [
    id,
    userId,
  ]);
  return rows[0] ?? null;
}

export async function createPost(input: {
  userId: string;
  content: string;
  platforms: string;
  scheduledAt: string;
  imageUrl?: string | null;
  status?: PostStatus;
  origin?: "agent" | "manual";
  needsApproval?: number;
  escalationReason?: string | null;
  demo?: number;
  carousel?: string | null;
  meta?: string | null;
}): Promise<Post> {
  const id = uid();
  await run(
    `INSERT INTO posts (id, user_id, content, image_url, platforms, scheduled_at, status, origin,
      needs_approval, escalation_reason, provider_id, error, reach, engagement, demo, carousel, meta, created_at, published_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, 0, 0, ?, ?, ?, ?, NULL)`,
    [
      id,
      input.userId,
      input.content,
      input.imageUrl ?? null,
      input.platforms,
      input.scheduledAt,
      input.status ?? "scheduled",
      input.origin ?? "manual",
      input.needsApproval ?? 0,
      input.escalationReason ?? null,
      input.demo ?? 0,
      input.carousel ?? null,
      input.meta ?? null,
      nowIso(),
    ],
  );
  const created = await getPost(input.userId, id);
  if (!created) throw new Error("Post creation failed");
  return created;
}

export async function updatePost(
  userId: string,
  id: string,
  fields: Partial<{
    content: string;
    platforms: string;
    scheduled_at: string;
    image_url: string | null;
    status: PostStatus;
    needs_approval: number;
    escalation_reason: string | null;
    error: string | null;
    provider_id: string | null;
    provider_ids: string | null;
    published_at: string | null;
    reach: number;
    engagement: number;
    demo: number;
    carousel: string | null;
    meta: string | null;
  }>,
): Promise<void> {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;
  const set = entries.map(([key]) => `${key} = ?`).join(", ");
  await run(`UPDATE posts SET ${set} WHERE id = ? AND user_id = ?`, [
    ...(entries.map(([, value]) => value as string | number | null) as (string | number | null)[]),
    id,
    userId,
  ]);
}

export async function deletePost(userId: string, id: string): Promise<void> {
  await run("DELETE FROM posts WHERE id = ? AND user_id = ?", [id, userId]);
}

export async function getDuePosts(now: string, limit = 100): Promise<Post[]> {
  return q<Post>(
    `SELECT * FROM posts WHERE status = 'scheduled' AND scheduled_at <= ? ORDER BY scheduled_at ASC LIMIT ?`,
    [now, limit],
  );
}

export async function countPostsToday(userId: string, dateKey: string, tz: string): Promise<number> {
  const rows = await q<{ n: number }>(
    "SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND substr(scheduled_at, 1, 10) = ?",
    [userId, dateKey],
  );
  // substr on UTC is not the local date; use a generous window instead.
  const start = new Date(`${dateKey}T00:00:00Z`);
  const from = new Date(start.getTime() - 14 * 3600_000).toISOString();
  const to = new Date(start.getTime() + 38 * 3600_000).toISOString();
  const rowsLocal = await q<{ n: number }>(
    "SELECT COUNT(*) AS n FROM posts WHERE user_id = ? AND scheduled_at >= ? AND scheduled_at <= ?",
    [userId, from, to],
  );
  void tz;
  return rowsLocal[0]?.n ?? rows[0]?.n ?? 0;
}

export async function getPlanPostsForDay(
  userId: string,
  dateKey: string,
  tz: string,
): Promise<Post[]> {
  const start = new Date(`${dateKey}T00:00:00Z`).getTime() - 14 * 3600_000;
  const end = start + 38 * 3600_000;
  const posts = await q<Post>(
    "SELECT * FROM posts WHERE user_id = ? AND scheduled_at >= ? AND scheduled_at <= ? ORDER BY scheduled_at ASC",
    [userId, new Date(start).toISOString(), new Date(end).toISOString()],
  );
  return posts.filter((p) => localDateKey(new Date(p.scheduled_at), tz) === dateKey);
}

export async function getPendingApprovalPosts(userId: string): Promise<Post[]> {
  return q<Post>(
    "SELECT * FROM posts WHERE user_id = ? AND status = 'pending' ORDER BY scheduled_at ASC",
    [userId],
  );
}

export async function getAssets(userId: string): Promise<Asset[]> {
  return q<Asset>("SELECT * FROM assets WHERE user_id = ? ORDER BY created_at DESC", [userId]);
}

export async function getAsset(userId: string, id: string): Promise<Asset | null> {
  const rows = await q<Asset>("SELECT * FROM assets WHERE id = ? AND user_id = ? LIMIT 1", [
    id,
    userId,
  ]);
  return rows[0] ?? null;
}

export async function addAsset(input: {
  userId: string;
  name: string;
  mime: string;
  dataUrl: string;
}): Promise<string> {
  const id = uid();
  await run("INSERT INTO assets (id, user_id, name, mime, data_url, created_at) VALUES (?, ?, ?, ?, ?, ?)", [
    id,
    input.userId,
    input.name,
    input.mime,
    input.dataUrl,
    nowIso(),
  ]);
  return id;
}

export async function deleteAsset(userId: string, id: string): Promise<void> {
  await run("DELETE FROM assets WHERE id = ? AND user_id = ?", [id, userId]);
}

export async function getInbox(userId: string, limit = 100): Promise<InboxItem[]> {
  return q<InboxItem>(
    "SELECT * FROM inbox_items WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, limit],
  );
}

export async function getInboxItem(userId: string, id: string): Promise<InboxItem | null> {
  const rows = await q<InboxItem>(
    "SELECT * FROM inbox_items WHERE id = ? AND user_id = ? LIMIT 1",
    [id, userId],
  );
  return rows[0] ?? null;
}

export async function createInboxItem(input: {
  userId: string;
  platform: Platform;
  kind?: "comment" | "message";
  author: string;
  body: string;
  postId?: string | null;
  status?: InboxStatus;
  reply?: string | null;
  reason?: string | null;
  providerRef?: string | null;
}): Promise<string> {
  const id = uid();
  await run(
    `INSERT INTO inbox_items (id, user_id, platform, kind, author, body, post_id, status, reply, reason, provider_ref, created_at, handled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL)`,
    [
      id,
      input.userId,
      input.platform,
      input.kind ?? "comment",
      input.author,
      input.body,
      input.postId ?? null,
      input.status ?? "new",
      input.reply ?? null,
      input.reason ?? null,
      input.providerRef ?? null,
      nowIso(),
    ],
  );
  return id;
}

export async function updateInboxItem(
  userId: string,
  id: string,
  fields: Partial<{
    status: InboxStatus;
    reply: string | null;
    reason: string | null;
    handled_at: string | null;
  }>,
): Promise<void> {
  const entries = Object.entries(fields).filter(([, value]) => value !== undefined);
  if (entries.length === 0) return;
  const set = entries.map(([key]) => `${key} = ?`).join(", ");
  await run(`UPDATE inbox_items SET ${set} WHERE id = ? AND user_id = ?`, [
    ...(entries.map(([, value]) => value as string | null) as (string | null)[]),
    id,
    userId,
  ]);
}

export async function countRepliesLastHour(userId: string): Promise<number> {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const rows = await q<{ n: number }>(
    "SELECT COUNT(*) AS n FROM inbox_items WHERE user_id = ? AND status IN ('agent_replied','approved') AND handled_at >= ?",
    [userId, since],
  );
  return rows[0]?.n ?? 0;
}

export async function log(
  userId: string,
  type: string,
  message: string,
  level: "info" | "warn" | "error" = "info",
): Promise<void> {
  await run(
    "INSERT INTO activity_log (id, user_id, type, level, message, created_at) VALUES (?, ?, ?, ?, ?, ?)",
    [uid(), userId, type, level, message, nowIso()],
  );
}

export async function hasLoggedToday(
  userId: string,
  type: string,
  dateKey: string,
  tz: string,
): Promise<boolean> {
  const rows = await q<{ created_at: string }>(
    "SELECT created_at FROM activity_log WHERE user_id = ? AND type = ? ORDER BY created_at DESC LIMIT 20",
    [userId, type],
  );
  return rows.some((r) => localDateKey(new Date(r.created_at), tz) === dateKey);
}

export async function countInboxNeedingApproval(userId: string): Promise<number> {
  const rows = await q<{ n: number }>(
    "SELECT COUNT(*) AS n FROM inbox_items WHERE user_id = ? AND status = 'needs_approval'",
    [userId],
  );
  return rows[0]?.n ?? 0;
}

export function parseProviderIds(raw: string | null | undefined): Partial<Record<Platform, string>> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Record<Platform, string>> = {};
    for (const platform of ["facebook", "instagram", "linkedin", "youtube"] as Platform[]) {
      const value = parsed[platform];
      if (typeof value === "string" && value) out[platform] = value;
    }
    return out;
  } catch {
    return {};
  }
}

export async function findInboxByProviderRef(
  userId: string,
  providerRef: string,
): Promise<InboxItem | null> {
  const rows = await q<InboxItem>(
    "SELECT * FROM inbox_items WHERE user_id = ? AND provider_ref = ? LIMIT 1",
    [userId, providerRef],
  );
  return rows[0] ?? null;
}

export async function getPostsToSchedule(
  userId: string,
  afterIso: string,
  beforeIso: string,
  limit = 20,
): Promise<Post[]> {
  return q<Post>(
    `SELECT * FROM posts WHERE user_id = ? AND status = 'scheduled' AND needs_approval = 0
      AND provider_id IS NULL AND scheduled_at > ? AND scheduled_at <= ?
      ORDER BY scheduled_at ASC LIMIT ?`,
    [userId, afterIso, beforeIso, limit],
  );
}

export async function claimPostForScheduling(userId: string, postId: string): Promise<boolean> {
  const updated = await run(
    "UPDATE posts SET provider_id = 'sending' WHERE id = ? AND user_id = ? AND provider_id IS NULL",
    [postId, userId],
  );
  return updated === 1;
}

export async function getPublishedPostsForAnalytics(
  userId: string,
  sinceIso: string,
  limit = 5,
): Promise<Post[]> {
  return q<Post>(
    `SELECT * FROM posts WHERE user_id = ? AND status = 'published' AND provider_ids IS NOT NULL
      AND demo = 0 AND published_at >= ? ORDER BY published_at DESC LIMIT ?`,
    [userId, sinceIso, limit],
  );
}

export async function getRecentPublishedPosts(userId: string, limit = 10): Promise<Post[]> {
  return q<Post>(
    `SELECT * FROM posts WHERE user_id = ? AND status = 'published' AND provider_ids IS NOT NULL
      ORDER BY published_at DESC LIMIT ?`,
    [userId, limit],
  );
}

export async function getLogs(userId: string, limit = 120): Promise<LogEntry[]> {
  return q<LogEntry>(
    "SELECT * FROM activity_log WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, limit],
  );
}

export async function getStats(userId: string, tz: string): Promise<Stats> {
  const from = new Date(Date.now() - 30 * 24 * 3600_000).toISOString();
  const posts = await q<Post>(
    "SELECT * FROM posts WHERE user_id = ? AND scheduled_at >= ? ORDER BY scheduled_at DESC",
    [userId, from],
  );
  const published = posts.filter((p) => p.status === "published");
  const reach = published.reduce((sum, p) => sum + p.reach, 0);
  const engagement = published.reduce((sum, p) => sum + p.engagement, 0);
  const scheduled = posts.filter((p) => p.status === "scheduled" || p.status === "pending").length;
  const dailyMap = new Map<string, { reach: number; engagement: number }>();
  for (let i = 6; i >= 0; i -= 1) {
    const d = new Date(Date.now() - i * 24 * 3600_000);
    dailyMap.set(localDateKey(d, tz), { reach: 0, engagement: 0 });
  }
  for (const p of published) {
    const key = localDateKey(new Date(p.scheduled_at), tz);
    const entry = dailyMap.get(key);
    if (entry) {
      entry.reach += p.reach;
      entry.engagement += p.engagement;
    }
  }
  return {
    published: published.length,
    scheduled,
    reach,
    engagement,
    rate: reach > 0 ? (engagement / reach) * 100 : 0,
    best: [...published].sort((a, b) => b.engagement - a.engagement).slice(0, 3),
    daily: [...dailyMap.entries()].map(([day, value]) => ({ day, ...value })),
  };
}

export async function listSchedulableUsers(): Promise<
  { user: User; settings: Settings }[]
> {
  const rows = await q<Settings & { email: string; locale: string; user_timezone: string }>(
    `SELECT s.*, u.email AS email, u.locale AS locale, u.timezone AS user_timezone
     FROM settings s JOIN users u ON u.id = s.user_id
     WHERE s.agent_paused = 0 AND s.brand_name != ''`,
  );
  const out: { user: User; settings: Settings }[] = [];
  for (const row of rows) {
    const user = await getUserById(row.user_id);
    if (user) out.push({ user, settings: row });
  }
  return out;
}

export async function isAllowedDay(settings: Settings, date: Date, tz: string): Promise<boolean> {
  const days = settings.allowed_days
    .split(",")
    .map((d) => Number.parseInt(d, 10))
    .filter((n) => Number.isFinite(n));
  const weekday = localWeekday(date, tz);
  const sundayFirst = weekday;
  const isoDay = sundayFirst === 0 ? 7 : sundayFirst;
  return days.includes(isoDay);
}

export async function getRecentPostTexts(userId: string, limit = 30): Promise<string[]> {
  const rows = await q<{ content: string }>(
    "SELECT content FROM posts WHERE user_id = ? ORDER BY created_at DESC LIMIT ?",
    [userId, limit],
  );
  return rows.map((row) => row.content).filter(Boolean);
}

export async function deleteUserAndData(userId: string): Promise<void> {
  await run("DELETE FROM agent_jobs WHERE user_id = ?", [userId]);
  await run("DELETE FROM posts WHERE user_id = ?", [userId]);
  await run("DELETE FROM assets WHERE user_id = ?", [userId]);
  await run("DELETE FROM inbox_items WHERE user_id = ?", [userId]);
  await run("DELETE FROM activity_log WHERE user_id = ?", [userId]);
  await run("DELETE FROM social_accounts WHERE user_id = ?", [userId]);
  await run("DELETE FROM user_api_keys WHERE user_id = ?", [userId]);
  await run("DELETE FROM settings WHERE user_id = ?", [userId]);
  await run("DELETE FROM users WHERE id = ?", [userId]);
}
