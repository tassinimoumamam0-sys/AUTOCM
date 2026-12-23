export const PLATFORMS = ["facebook", "instagram", "linkedin", "youtube"] as const;
export type Platform = (typeof PLATFORMS)[number];

/** Réseaux réellement connectables aujourd'hui. Meta et LinkedIn arrivent plus tard. */
export const ACTIVE_PLATFORMS = ["youtube"] as const;
export const COMING_SOON_PLATFORMS: readonly Platform[] = ["facebook", "instagram", "linkedin"];

export function isPlatformAvailable(platform: Platform): boolean {
  return platform === "youtube";
}

export function isPlatformComingSoon(platform: Platform): boolean {
  return (COMING_SOON_PLATFORMS as readonly string[]).includes(platform);
}

export const PLATFORM_LABELS: Record<Platform, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  youtube: "YouTube",
};

export type Locale = "fr" | "en";

export type User = {
  id: string;
  email: string;
  password_hash: string | null;
  name: string | null;
  google_id: string | null;
  locale: Locale;
  timezone: string;
  created_at: string;
};

export type Settings = {
  user_id: string;
  brand_name: string;
  avatar_asset_id: string | null;
  avatar_prompt: string;
  activity: string;
  description: string;
  website: string;
  audience: string;
  tone: string;
  language: string;
  post_length: string;
  emojis: number;
  hashtags: number;
  topics: string;
  banned_words: string;
  goal: string;
  mix_educational: number;
  mix_entertaining: number;
  mix_promotional: number;
  mix_behind: number;
  content_type: string;
  posts_per_day: number;
  auto_posts_per_day: number;
  review_posts_per_day: number;
  preferred_times: string;
  allowed_days: string;
  timezone: string;
  reply_rules: string;
  escalation_cases: string;
  mode: "auto" | "validation";
  agent_paused: number;
  notify_email: number;
  video_duration: number;
  video_aspect: string;
  image_count: number;
  image_style: string;
  dry_run: number;
  updated_at: string;
};

export type PostStatus =
  | "scheduled"
  | "pending"
  | "published"
  | "failed"
  | "rejected"
  | "ready"
  | "draft";

export type Post = {
  id: string;
  user_id: string;
  content: string;
  image_url: string | null;
  platforms: string;
  scheduled_at: string;
  status: PostStatus;
  origin: "agent" | "manual";
  needs_approval: number;
  escalation_reason: string | null;
  provider_id: string | null;
  provider_ids: string | null;
  error: string | null;
  reach: number;
  engagement: number;
  demo: number;
  carousel: string | null;
  meta: string | null;
  created_at: string;
  published_at: string | null;
};

export type SocialAccount = {
  id: string;
  user_id: string;
  platform: Platform;
  handle: string | null;
  active: number;
  provider: string;
  provider_ref: string | null;
  access_token: string | null;
  refresh_token: string | null;
  token_expires_at: string | null;
  metadata: string | null;
  connected_at: string;
};

export type Asset = {
  id: string;
  user_id: string;
  name: string;
  mime: string;
  data_url: string;
  created_at: string;
};

export type InboxStatus = "new" | "agent_replied" | "needs_approval" | "approved" | "ignored";

export type InboxItem = {
  id: string;
  user_id: string;
  platform: Platform;
  kind: "comment" | "message";
  author: string;
  body: string;
  post_id: string | null;
  status: InboxStatus;
  reply: string | null;
  reason: string | null;
  provider_ref: string | null;
  created_at: string;
  handled_at: string | null;
};

export type LogEntry = {
  id: string;
  user_id: string;
  type: string;
  level: "info" | "warn" | "error";
  message: string;
  created_at: string;
};

export type Stats = {
  published: number;
  scheduled: number;
  reach: number;
  engagement: number;
  rate: number;
  best: Post[];
  daily: { day: string; reach: number; engagement: number }[];
};

export function parsePlatforms(raw: string): Platform[] {
  return raw
    .split(",")
    .map((p) => p.trim())
    .filter((p): p is Platform => (PLATFORMS as readonly string[]).includes(p));
}

export function isPlatform(value: string): value is Platform {
  return (PLATFORMS as readonly string[]).includes(value);
}
