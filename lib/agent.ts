import "server-only";
import {
  claimPostForScheduling,
  countRepliesLastHour,
  createInboxItem,
  createPost,
  findInboxByProviderRef,
  getActiveAccounts,
  getAsset,
  getAssets,
  getDuePosts,
  getInbox,
  getPlanPostsForDay,
  getPublishedPostsForAnalytics,
  getRecentPublishedPosts,
  getSettings,
  getStats,
  getUserById,
  hasLoggedToday,
  isAllowedDay,
  listSchedulableUsers,
  log,
  parseProviderIds,
  updateInboxItem,
  updatePost,
} from "./data";
import { aiConfiguredForUser, assessSensitivity, generatePostContent, generateReply } from "./ai";
import {
  fetchComments,
  getPostAnalytics,
  publishPost,
  replyToComment,
  socialConfigured,
  type PublishMedia,
} from "./social";
import { sendDailyReport, sendPublishFailure, sendSensitiveAlert } from "./email";
import type { InboxItem, Platform, Post, Settings, User } from "./types";
import { isPlatformAvailable, PLATFORM_LABELS, parsePlatforms } from "./types";
import { dispatchYouTubeAutomation } from "./automation";
import { clamp, localDateKey, zonedTimeToUtc } from "./util";

export const MAX_POSTS_PER_DAY = 10;
export const MAX_REPLIES_PER_HOUR = 20;

function timesFor(settings: Settings): string[] {
  const times = settings.preferred_times
    .split(",")
    .map((t) => t.trim())
    .filter((t) => /^\d{2}:\d{2}$/.test(t));
  return times.length > 0 ? times : ["09:00", "18:00"];
}

async function mediaForPost(post: Post): Promise<PublishMedia | null> {
  if (!post.image_url?.startsWith("/api/assets/")) return null;
  const assetId = post.image_url.slice("/api/assets/".length);
  const asset = await getAsset(post.user_id, assetId);
  if (!asset) return null;
  return { assetId: asset.id, dataUrl: asset.data_url, mime: asset.mime, name: asset.name };
}

export async function ensureDailyPlan(
  userId: string,
  opts: { force?: boolean } = {},
): Promise<{ created: number; usedAi: boolean; reason?: string }> {
  const settings = await getSettings(userId);
  if (!settings) return { created: 0, usedAi: false, reason: "no_settings" };
  if (settings.agent_paused === 1) return { created: 0, usedAi: false, reason: "paused" };
  const tz = settings.timezone || "Europe/Paris";
  const now = new Date();
  const dateKey = localDateKey(now, tz);
  if (!(await isAllowedDay(settings, now, tz)) && !opts.force) {
    return { created: 0, usedAi: false, reason: "day_not_allowed" };
  }
  const target = clamp(settings.posts_per_day, 1, MAX_POSTS_PER_DAY);
  const existing = await getPlanPostsForDay(userId, dateKey, tz);
  const missing = target - existing.length;
  if (missing <= 0) return { created: 0, usedAi: false, reason: "full" };

  const activeAccounts = await getActiveAccounts(userId);
  if (activeAccounts.length === 0) return { created: 0, usedAi: false, reason: "no_accounts" };

  // Aujourd'hui seul YouTube est actif : les publications texte ne concernent que
  // les réseaux disponibles hors YouTube. Les vidéos YouTube passent par GitHub Actions.
  const eligibleAccounts = activeAccounts.filter(
    (account) => isPlatformAvailable(account.platform) && account.platform !== "youtube",
  );
  if (eligibleAccounts.length === 0) {
    const hasYoutube = activeAccounts.some(
      (account) => account.platform === "youtube" && isPlatformAvailable(account.platform),
    );
    return { created: 0, usedAi: false, reason: hasYoutube ? "video_only" : "no_active_platform" };
  }

  if (!(await aiConfiguredForUser(userId))) {
    if (!(await hasLoggedToday(userId, "ai_missing", dateKey, tz))) {
      await log(
        userId,
        "ai_missing",
        "Génération impossible : aucune clé Gemini n'est configurée. Ajoutez votre clé dans Réglages › Clés API.",
        "error",
      );
    }
    return { created: 0, usedAi: false, reason: "ai_not_configured" };
  }

  const times = timesFor(settings);
  const assets = settings.content_type === "texte" ? [] : await getAssets(userId);
  const imageAssets = assets.filter(
    (asset) => asset.mime.startsWith("image/") && !asset.mime.includes("svg"),
  );
  let usedAi = false;
  let created = 0;
  let skippedForPlatforms = false;

  for (let i = existing.length; i < target; i += 1) {
    const content = await generatePostContent(settings, i);
    if (!content) {
      await log(
        userId,
        "generation_error",
        "Échec de génération IA (clé refusée, quota Gemini atteint ou réponse vide).",
        "error",
      );
      break;
    }
    usedAi = true;
    const time = times[i % times.length];
    let when = zonedTimeToUtc(dateKey, time, tz);
    if (when.getTime() < Date.now() - 60_000) {
      when = new Date(Date.now() + 2 * 60_000);
    }
    const useImage =
      imageAssets.length > 0 &&
      (settings.content_type === "photos" || (settings.content_type === "both" && i % 2 === 1));
    const asset = useImage ? imageAssets[i % imageAssets.length] : null;

    // L'agent automatique publie du texte ou des images. YouTube exige une vidéo
    // (publication manuelle depuis le calendrier) et Instagram exige une image.
    const compatibleAccounts = eligibleAccounts.filter((account) => {
      if (account.platform === "youtube") return false;
      if (account.platform === "instagram") return Boolean(asset);
      return isPlatformAvailable(account.platform);
    });
    if (compatibleAccounts.length === 0) {
      skippedForPlatforms = true;
      continue;
    }

    const status = settings.mode === "auto" ? "scheduled" : "pending";
    await createPost({
      userId,
      content,
      platforms: compatibleAccounts.map((a) => a.platform).join(","),
      scheduledAt: when.toISOString(),
      imageUrl: asset ? `/api/assets/${asset.id}` : null,
      status,
      origin: "agent",
      needsApproval: status === "pending" ? 1 : 0,
      escalationReason: null,
      demo: 0,
    });
    created += 1;
  }

  if (created > 0) {
    await log(userId, "generation", `${created} publication(s) générée(s) avec Gemini.`);
  } else if (skippedForPlatforms) {
    await log(
      userId,
      "generation_skip",
      "Aucune publication générée : les réseaux connectés exigent une image (Instagram) ou une vidéo (YouTube). Ajoutez un média ou publiez manuellement.",
      "warn",
    );
  }
  return { created, usedAi };
}

/** Publie immédiatement les publications dues via les API officielles des réseaux. */
export async function publishDuePosts(
  userId: string,
): Promise<{ published: number; failed: number }> {
  const settings = await getSettings(userId);
  const user = await getUserById(userId);
  if (!settings || !user || settings.agent_paused === 1) {
    return { published: 0, failed: 0 };
  }
  const accounts = (await getActiveAccounts(userId)).filter((account) =>
    isPlatformAvailable(account.platform),
  );
  if (accounts.length === 0) return { published: 0, failed: 0 };
  const due = (await getDuePosts(new Date().toISOString())).filter(
    (p) => p.user_id === userId && !p.provider_id && p.needs_approval === 0,
  );
  let published = 0;
  let failed = 0;

  for (const post of due) {
    // Réservation atomique : deux ticks simultanés ne peuvent pas publier deux fois le même post.
    const claimed = await claimPostForScheduling(userId, post.id);
    if (!claimed) continue;
    const targetPlatforms = parsePlatforms(post.platforms);
    const media = await mediaForPost(post);
    // YouTube n'accepte que des vidéos : ne jamais envoyer un post texte seul à son API.
    const targets = accounts.filter((account) => {
      if (!targetPlatforms.includes(account.platform)) return false;
      if (account.platform === "youtube") {
        return Boolean(media && media.mime.startsWith("video/"));
      }
      return true;
    });
    if (targets.length === 0) {
      failed += 1;
      const youtubeOnly =
        targetPlatforms.includes("youtube") &&
        targetPlatforms.every((platform) => platform === "youtube");
      const reason = youtubeOnly
        ? "YouTube publie uniquement des vidéos. Ajoutez une vidéo dans la bibliothèque ou utilisez « Générer maintenant » pour créer une vidéo automatiquement."
        : "Aucun réseau actif parmi les réseaux choisis pour cette publication.";
      await updatePost(userId, post.id, { status: "failed", error: reason, provider_id: null });
      await log(userId, "publication_error", `Échec de publication : ${reason}`, "error");
      await sendPublishFailure(user, settings, post, reason);
      continue;
    }

    if (!socialConfigured()) {
      failed += 1;
      const reason =
        "Aucune API sociale officielle n'est configurée sur le serveur (Meta, LinkedIn ou YouTube).";
      await updatePost(userId, post.id, { status: "failed", error: reason, provider_id: null });
      await log(userId, "publication_error", `Échec de publication : ${reason}`, "error");
      await sendPublishFailure(user, settings, post, reason);
      continue;
    }

    const outcome = await publishPost({ content: post.content, accounts: targets, media });
    const providerIds: Partial<Record<Platform, string>> = {};
    for (const [platform, result] of Object.entries(outcome.results)) {
      if (result?.ok && result.id) providerIds[platform as Platform] = result.id;
    }
    const firstId = Object.values(providerIds)[0] ?? null;

    if (outcome.ok) {
      await updatePost(userId, post.id, {
        status: "published",
        published_at: new Date().toISOString(),
        provider_id: firstId,
        provider_ids: JSON.stringify(providerIds),
        error: outcome.error,
        demo: 0,
        reach: 0,
        engagement: 0,
      });
      published += 1;
      const succeeded = Object.keys(providerIds)
        .map((p) => PLATFORM_LABELS[p as Platform])
        .join(", ");
      if (outcome.error) {
        await log(
          userId,
          "publication",
          `Publication partielle (${succeeded || "aucun réseau"}) : ${outcome.error}`,
          "warn",
        );
      } else {
        await log(userId, "publication", `Publication envoyée sur ${succeeded}.`, "info");
      }
    } else {
      failed += 1;
      const reason = outcome.error ?? "raison inconnue";
      await updatePost(userId, post.id, {
        status: "failed",
        error: reason,
        provider_id: null,
        provider_ids: null,
      });
      await log(userId, "publication_error", `Échec de publication : ${reason}`, "error");
      await sendPublishFailure(user, settings, post, reason);
    }
  }
  return { published, failed };
}

/** Relève les nouveaux commentaires des publications récentes (Facebook, Instagram, YouTube). */
export async function syncInbox(userId: string): Promise<number> {
  const accounts = (await getActiveAccounts(userId)).filter((account) =>
    isPlatformAvailable(account.platform),
  );
  if (accounts.length === 0) return 0;
  const posts = await getRecentPublishedPosts(userId, 8);
  if (posts.length === 0) return 0;
  let queued = 0;

  for (const account of accounts) {
    if (account.platform === "linkedin") continue;
    for (const post of posts.slice(0, 5)) {
      const remoteId = parseProviderIds(post.provider_ids)[account.platform];
      if (!remoteId) continue;
      const result = await fetchComments(account, remoteId);
      if (!result.ok) continue;
      for (const comment of result.comments) {
        if (await findInboxByProviderRef(userId, comment.commentId)) continue;
        await createInboxItem({
          userId,
          platform: account.platform,
          kind: "comment",
          author: comment.author.slice(0, 80) || "Visiteur",
          body: comment.body.slice(0, 4000),
          postId: post.id,
          providerRef: comment.commentId,
        });
        await log(
          userId,
          "inbox",
          `Nouveau commentaire reçu sur ${PLATFORM_LABELS[account.platform]}.`,
        );
        queued += 1;
      }
    }
  }
  return queued;
}

/** Importe les statistiques réelles des publications récentes depuis chaque réseau. */
export async function refreshAnalytics(userId: string): Promise<number> {
  if (!socialConfigured()) return 0;
  const accounts = (await getActiveAccounts(userId)).filter((account) =>
    isPlatformAvailable(account.platform),
  );
  if (accounts.length === 0) return 0;
  const since = new Date(Date.now() - 48 * 3600_000).toISOString();
  const posts = await getPublishedPostsForAnalytics(userId, since, 5);
  let updated = 0;
  for (const post of posts) {
    const ids = parseProviderIds(post.provider_ids);
    let reach = 0;
    let engagement = 0;
    let found = false;
    for (const account of accounts) {
      const remoteId = ids[account.platform];
      if (!remoteId) continue;
      const stats = await getPostAnalytics(account, remoteId);
      if (!stats.ok) continue;
      found = true;
      reach += stats.reach;
      engagement += stats.engagement;
    }
    if (!found) continue;
    await updatePost(userId, post.id, {
      reach: Math.round(reach),
      engagement: Math.round(engagement),
    });
    updated += 1;
  }
  return updated;
}

export async function processInboxItem(
  userId: string,
  item: InboxItem,
): Promise<"approved" | "replied" | "escalated" | "skipped"> {
  const settings = await getSettings(userId);
  const user = await getUserById(userId);
  if (!settings || !user || settings.agent_paused === 1) return "skipped";

  const assessment = assessSensitivity(item.body, settings);
  if (assessment.needsApproval) {
    await updateInboxItem(userId, item.id, {
      status: "needs_approval",
      reason: assessment.reason,
    });
    await log(
      userId,
      "escalation",
      `Message de ${item.author} mis en attente : ${assessment.reason}.`,
      "warn",
    );
    await sendSensitiveAlert(user, settings, {
      author: item.author,
      body: item.body,
      reason: assessment.reason ?? "À vérifier",
    });
    return "escalated";
  }

  const replies = await countRepliesLastHour(userId);
  if (replies >= MAX_REPLIES_PER_HOUR) {
    await log(userId, "quota", "Limite de réponses par heure atteinte.", "warn");
    return "skipped";
  }

  const holdForApproval = async (reason: string, reply: string | null = null) => {
    await updateInboxItem(userId, item.id, { status: "needs_approval", reply, reason });
    await log(userId, "escalation", `Message de ${item.author} mis en attente : ${reason}.`, "warn");
    await sendSensitiveAlert(user, settings, { author: item.author, body: item.body, reason });
    return "escalated" as const;
  };

  if (!socialConfigured()) {
    return holdForApproval("Réponse automatique indisponible : aucune API sociale n'est configurée.");
  }
  if (!(await aiConfiguredForUser(userId))) {
    return holdForApproval(
      "Réponse automatique impossible : aucune clé Gemini n'est configurée (Réglages › Clés API).",
    );
  }
  if (!item.provider_ref) {
    return holdForApproval("Réponse automatique impossible : identifiant du commentaire manquant.");
  }

  const reply = await generateReply(settings, item.author, item.body);
  if (!reply) {
    return holdForApproval("Génération de réponse impossible (Gemini indisponible ou réponse vide).");
  }

  let sent = await replyToComment(userId, item.platform, item.provider_ref, reply);
  if (!sent.ok) {
    await new Promise((resolve) => setTimeout(resolve, 1200));
    sent = await replyToComment(userId, item.platform, item.provider_ref, reply);
  }
  if (!sent.ok) {
    await updateInboxItem(userId, item.id, {
      status: "needs_approval",
      reply,
      reason: `Envoi impossible : ${sent.error ?? "erreur inconnue"}`,
    });
    await log(
      userId,
      "reply_error",
      `Réponse à ${item.author} non envoyée : ${sent.error ?? "erreur inconnue"}.`,
      "error",
    );
    return "escalated";
  }

  await updateInboxItem(userId, item.id, {
    status: "agent_replied",
    reply,
    handled_at: new Date().toISOString(),
  });
  await log(userId, "reply", `Réponse automatique envoyée à ${item.author}.`);
  return "replied";
}

export async function processInbox(userId: string): Promise<{ replied: number; escalated: number }> {
  const items = await getInbox(userId, 50);
  let replied = 0;
  let escalated = 0;
  for (const item of items) {
    if (item.status !== "new") continue;
    const outcome = await processInboxItem(userId, item);
    if (outcome === "replied") replied += 1;
    if (outcome === "escalated") escalated += 1;
  }
  return { replied, escalated };
}

export type AgentTickResult = {
  users: number;
  created: number;
  scheduled: number;
  published: number;
  failed: number;
  replied: number;
  escalated: number;
  comments: number;
  youtubeDispatched: boolean;
  youtubeReason: string | null;
  youtubeTitle: string | null;
};

export async function runAgentTick(userId?: string): Promise<AgentTickResult> {
  const targets = userId
    ? await (async () => {
        const user = await getUserById(userId);
        const settings = await getSettings(userId);
        return user && settings ? [{ user, settings }] : [];
      })()
    : await listSchedulableUsers();

  const totals: AgentTickResult = {
    users: targets.length,
    created: 0,
    scheduled: 0,
    published: 0,
    failed: 0,
    replied: 0,
    escalated: 0,
    comments: 0,
    youtubeDispatched: false,
    youtubeReason: null,
    youtubeTitle: null,
  };
  for (const { user, settings } of targets) {
    if (settings.agent_paused === 1) continue;
    const plan = await ensureDailyPlan(user.id);
    totals.created += plan.created;
    const publish = await publishDuePosts(user.id);
    totals.published += publish.published;
    totals.failed += publish.failed;
    const comments = await syncInbox(user.id);
    totals.comments += comments;
    const inbox = await processInbox(user.id);
    totals.replied += inbox.replied;
    totals.escalated += inbox.escalated;
    await refreshAnalytics(user.id);

    if (settings.notify_email) {
      const tz = settings.timezone || user.timezone;
      const dateKey = localDateKey(new Date(), tz);
      const hour = Number(
        new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hour12: false, timeZone: tz }).format(new Date()),
      );
      if (hour === 18 && !(await hasLoggedToday(user.id, "daily_report", dateKey, tz))) {
        const stats = await getStats(user.id, tz);
        await sendDailyReport(user, settings, {
          published: stats.published,
          scheduled: stats.scheduled,
          replies: inbox.replied,
          problems: totals.failed,
        });
        await log(user.id, "daily_report", "Rapport quotidien envoyé par email.");
      }
    }
  }
  // Bouton « Générer maintenant » : déclenchement immédiat pour cet utilisateur.
  // Cron : déclenchement limité à un appel toutes les 5 heures par utilisateur.
  const dispatch = await dispatchYouTubeAutomation(userId ? { userId, force: true } : {});
  totals.youtubeDispatched = dispatch.dispatched;
  totals.youtubeReason = dispatch.reason ?? null;
  totals.youtubeTitle = dispatch.title ?? null;
  return totals;
}
