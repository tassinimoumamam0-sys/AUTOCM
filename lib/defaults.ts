import type { SettingsInput } from "./data";
import type { Settings } from "./types";

export type { SettingsInput };
import { bool, clamp, str } from "./util";

export const DEFAULT_REPLY_RULES =
  "Remercier poliment, répondre brièvement, ne jamais donner de prix ni de date, inviter à passer en message privé pour les demandes précises.";

export const DEFAULT_ESCALATION =
  "promotions et prix, plaintes graves, sujets politiques, juridiques ou sensibles, prises de position, doute";

export const DEFAULT_SETTINGS: SettingsInput = {
  brand_name: "",
  avatar_asset_id: null,
  avatar_prompt: "",
  activity: "",
  description: "",
  website: "",
  audience: "",
  tone: "professionnel",
  language: "fr",
  post_length: "moyen",
  emojis: 1,
  hashtags: 1,
  topics: "",
  banned_words: "",
  goal: "notoriete",
  mix_educational: 40,
  mix_entertaining: 20,
  mix_promotional: 25,
  mix_behind: 15,
  content_type: "both",
  posts_per_day: 20,
  auto_posts_per_day: 15,
  review_posts_per_day: 5,
  preferred_times: "09:00,18:00",
  allowed_days: "1,2,3,4,5,6,7",
  timezone: "Europe/Paris",
  reply_rules: DEFAULT_REPLY_RULES,
  escalation_cases: DEFAULT_ESCALATION,
  mode: "validation",
  agent_paused: 0,
  notify_email: 1,
  video_duration: 60,
  video_aspect: "16:9",
  image_count: 3,
  image_style: "photorealiste",
  dry_run: 0,
};

export const IMAGE_STYLE_VALUES = [
  "photorealiste",
  "illustration",
  "cinematique",
  "minimaliste",
  "vibrant",
  "aquarelle",
];

export function settingsToInput(settings: Settings): SettingsInput {
  const { user_id: _userId, updated_at: _updatedAt, ...rest } = settings;
  return rest;
}

export function parseSettingsForm(formData: FormData, base: SettingsInput): SettingsInput {
  const times = str(formData.get("preferred_times"))
    .split(/[,;\s]+/)
    .map((value) => value.trim())
    .filter((value) => /^([01]\d|2[0-3]):[0-5]\d$/.test(value));
  const days = formData
    .getAll("days")
    .map((value) => String(value))
    .filter((value) => /^[1-7]$/.test(value));
  const language = str(formData.get("language"), base.language);
  const mode = str(formData.get("mode"));
  const goal = str(formData.get("goal"), base.goal);
  const tone = str(formData.get("tone"), base.tone);
  const length = str(formData.get("post_length"), base.post_length);
  const contentType = str(formData.get("content_type"), base.content_type);

  return {
    brand_name: str(formData.get("brand_name"), base.brand_name),
    avatar_asset_id: base.avatar_asset_id,
    avatar_prompt: str(formData.get("avatar_prompt"), base.avatar_prompt),
    activity: str(formData.get("activity"), base.activity),
    description: str(formData.get("description"), base.description),
    website: str(formData.get("website"), base.website),
    audience: str(formData.get("audience"), base.audience),
    tone: ["professionnel", "amical", "humoristique", "premium"].includes(tone) ? tone : "professionnel",
    language: ["fr", "en"].includes(language) ? language : "fr",
    post_length: ["court", "moyen", "long"].includes(length) ? length : "moyen",
    emojis: bool(formData.get("emojis")),
    hashtags: bool(formData.get("hashtags")),
    topics: str(formData.get("topics"), base.topics),
    banned_words: str(formData.get("banned_words"), base.banned_words),
    goal: ["notoriete", "ventes", "abonnes", "engagement"].includes(goal) ? goal : "notoriete",
    mix_educational: clamp(Number(formData.get("mix_educational") ?? base.mix_educational), 0, 100),
    mix_entertaining: clamp(Number(formData.get("mix_entertaining") ?? base.mix_entertaining), 0, 100),
    mix_promotional: clamp(Number(formData.get("mix_promotional") ?? base.mix_promotional), 0, 100),
    mix_behind: clamp(Number(formData.get("mix_behind") ?? base.mix_behind), 0, 100),
    content_type: ["texte", "photos", "both"].includes(contentType) ? contentType : "both",
    posts_per_day: clamp(
      Number(formData.get("auto_posts_per_day") ?? base.auto_posts_per_day) +
        Number(formData.get("review_posts_per_day") ?? base.review_posts_per_day),
      1,
      20,
    ),
    auto_posts_per_day: clamp(
      Number(
        formData.get("auto_posts_per_day") ??
          (formData.get("posts_per_day") !== null ? formData.get("posts_per_day") : base.auto_posts_per_day),
      ),
      0,
      20,
    ),
    review_posts_per_day: clamp(
      Number(
        formData.get("review_posts_per_day") ??
          (formData.get("posts_per_day") !== null ? 0 : base.review_posts_per_day),
      ),
      0,
      20,
    ),
    preferred_times: times.length > 0 ? times.join(",") : base.preferred_times,
    allowed_days: days.length > 0 ? days.join(",") : base.allowed_days,
    timezone: str(formData.get("timezone"), base.timezone) || "Europe/Paris",
    reply_rules: str(formData.get("reply_rules"), base.reply_rules),
    escalation_cases: str(formData.get("escalation_cases"), base.escalation_cases),
    mode: mode === "auto" ? "auto" : "validation",
    agent_paused: base.agent_paused,
    notify_email: bool(formData.get("notify_email")),
    // Champs absents d'un formulaire (onboarding) : on conserve la valeur existante.
    video_duration:
      formData.get("video_duration") !== null
        ? clamp(Math.round(Number(formData.get("video_duration"))), 5, 600)
        : base.video_duration,
    video_aspect:
      formData.get("video_aspect") !== null
        ? ["9:16", "16:9"].includes(str(formData.get("video_aspect")))
          ? str(formData.get("video_aspect"))
          : base.video_aspect
        : base.video_aspect,
    image_count:
      formData.get("image_count") !== null
        ? clamp(Math.round(Number(formData.get("image_count"))), 1, 10)
        : base.image_count,
    image_style:
      formData.get("image_style") !== null
        ? IMAGE_STYLE_VALUES.includes(str(formData.get("image_style")))
          ? str(formData.get("image_style"))
          : base.image_style
        : base.image_style,
    dry_run:
      formData.get("dry_run") !== null || formData.get("dry_run_present") !== null
        ? bool(formData.get("dry_run"))
        : base.dry_run,
  };
}
