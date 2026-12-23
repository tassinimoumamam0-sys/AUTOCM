import {
  createPost,
  getActiveAccounts,
  getAsset,
  getRecentPostTexts,
  getSettings,
  getUserApiKeys,
  getUserById,
  listSchedulableUsers,
  log,
  updatePost,
} from "@/lib/data";
import { freshYouTubeToken } from "@/lib/social";
import { nowIso } from "@/lib/db";
import { envValue } from "@/lib/env";
import { updateLatestJobForUser } from "@/lib/queue";
import { contentHash } from "@/scripts/agents/qa.mjs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

/**
 * GET : liste des tâches vidéo pour le workflow GitHub Actions (9 agents).
 * Renvoie le jeton YouTube rafraîchi, les réglages (durée exacte, format, mode brouillon,
 * dry-run), la référence avatar et les textes récents (détection de doublons par l'Agent QA).
 */
export async function GET(request: Request) {
  if (!authorized(request)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  try {
    const users = await listSchedulableUsers();
    const jobs: Record<string, unknown>[] = [];
    for (const { user, settings } of users) {
      if (settings.agent_paused === 1) continue;
      const accounts = await getActiveAccounts(user.id);
      const yt = accounts.find((account) => account.platform === "youtube");
      if (!yt) continue;
      const accessToken = await freshYouTubeToken(yt);
      if (!accessToken) continue;
      const keys = await getUserApiKeys(user.id);
      let avatarDataUrl = "";
      if (settings.avatar_asset_id) {
        const asset = await getAsset(user.id, settings.avatar_asset_id);
        if (asset && /^image\/(jpeg|png|webp)$/i.test(asset.mime) && asset.data_url.length < 1_500_000) {
          avatarDataUrl = asset.data_url;
        }
      }
      const recentTexts = await getRecentPostTexts(user.id, 20);
      jobs.push({
        userId: user.id,
        brand: {
          name: settings.brand_name,
          brand_name: settings.brand_name,
          activity: settings.activity,
          description: settings.description,
          audience: settings.audience,
          tone: settings.tone,
          language: settings.language,
          topics: settings.topics,
          bannedWords: settings.banned_words,
          banned_words: settings.banned_words,
          goal: settings.goal,
          hashtags: settings.hashtags === 1,
          mode: settings.mode,
          videoDuration: settings.video_duration,
          videoAspect: settings.video_aspect,
          imageCount: settings.image_count,
          imageStyle: settings.image_style,
          dryRun: settings.dry_run === 1 || envValue("AGENTS_DRY_RUN") === "1",
          timezone: settings.timezone || user.timezone,
          preferredTimes: settings.preferred_times,
          allowedDays: settings.allowed_days,
          avatarDataUrl,
          imageProvider: envValue("IMAGE_PROVIDER"),
          voice: envValue("TTS_VOICE"),
        },
        youtube: {
          channelId: yt.provider_ref,
          handle: yt.handle,
          accessToken,
        },
        // Clés personnelles de l'utilisateur (Réglages › Clés API).
        aiKeys: {
          gemini: keys.gemini || "",
          pixabay: keys.pixabay || "",
        },
        recentTexts,
        recentHashes: recentTexts.map((text) => contentHash(text)),
      });
    }
    return Response.json({ ok: true, jobs, at: nowIso() });
  } catch (error) {
    console.error("youtube jobs failed", error);
    return Response.json({ ok: false, error: "jobs_failed" }, { status: 500 });
  }
}

/**
 * POST : retour du workflow GitHub Actions (9 agents + QA + rendu + publication).
 * Gère : publication réelle, brouillon privé (mode validation), dry-run, blocage QA.
 */
export async function POST(request: Request) {
  if (!authorized(request)) {
    return Response.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return Response.json({ ok: false, error: "invalid_json" }, { status: 400 });
  }
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!userId) return Response.json({ ok: false, error: "missing_user" }, { status: 400 });
  const user = await getUserById(userId);
  const settings = await getSettings(userId);
  const title = typeof body.title === "string" && body.title ? body.title.slice(0, 300) : "Vidéo YouTube";
  const description = typeof body.description === "string" ? body.description.slice(0, 4000) : "";
  const status = typeof body.status === "string" ? body.status : body.ok === true ? "published" : "failed";
  const dryRun = body.dryRun === true || status === "dry_run";
  const error = typeof body.error === "string" ? body.error.slice(0, 600) : "";
  const qa = body.qa && typeof body.qa === "object" ? body.qa : null;
  const duration = typeof body.duration === "number" ? body.duration : null;
  const meta = JSON.stringify({
    source: "agents",
    qa,
    duration,
    dryRun,
    summary: body.summary ?? null,
  }).slice(0, 20_000);

  if (dryRun && status !== "failed") {
    await log(
      userId,
      "agent_dry_run",
      `Simulation (dry-run) terminée : « ${title} » — QA ${(qa as { verdict?: string } | null)?.verdict ?? "pass"} (${(qa as { score?: number } | null)?.score ?? "?"}/100), ${duration ?? "?"} s. Aucune publication réelle.`,
    );
    await updateLatestJobForUser(userId, "youtube_video", { status: "done", result: { status: "dry_run", title } });
    return Response.json({ ok: true, dryRun: true });
  }

  if (body.ok !== true) {
    if (status === "draft") {
      // Bloqué par l'Agent QA ou révisions épuisées : brouillon à relire, rien n'est publié.
      const post = await createPost({
        userId,
        content: description ? `${title}\n\n${description}` : title,
        platforms: "youtube",
        scheduledAt: nowIso(),
        status: "draft",
        origin: "agent",
        needsApproval: 1,
        escalationReason: error || "Contrôle qualité : à relire avant publication.",
        meta,
      });
      await log(
        userId,
        "agent_qa_block",
        `Vidéo mise en brouillon (contrôle qualité) : ${error || "risque détecté"}. Rien n'a été publié.`,
        "warn",
      );
      await updateLatestJobForUser(userId, "youtube_video", { status: "done", result: { status: "draft", postId: post.id } });
      return Response.json({ ok: true, postId: post.id, status: "draft" });
    }
    await log(userId, "youtube_auto_error", `Automatisation YouTube échouée : ${error || "erreur inconnue"}.`, "error");
    await updateLatestJobForUser(userId, "youtube_video", { status: "failed", error: error || "erreur inconnue" });
    return Response.json({ ok: true, status: "failed" });
  }

  const videoId = typeof body.videoId === "string" ? body.videoId : "";
  if (!videoId) return Response.json({ ok: false, error: "missing_video_id" }, { status: 400 });
  const draft = body.draft === true || status === "ready" || settings?.mode === "validation";
  const when = nowIso();
  const post = await createPost({
    userId,
    content: description ? `${title}\n\n${description}` : title,
    platforms: "youtube",
    scheduledAt: when,
    status: draft ? "ready" : "published",
    origin: "agent",
    needsApproval: draft ? 1 : 0,
    escalationReason: draft ? "Vidéo envoyée en privé (mode validation) : validez-la dans YouTube Studio." : null,
    meta,
  });
  await updatePost(userId, post.id, {
    status: draft ? "ready" : "published",
    published_at: draft ? null : when,
    provider_id: videoId,
    provider_ids: JSON.stringify({ youtube: videoId }),
    error: draft ? "Vidéo privée : à valider dans YouTube Studio." : null,
  });
  await log(
    userId,
    "youtube_auto",
    draft
      ? `Vidéo générée par les 9 agents et envoyée en privé sur YouTube (mode validation) : ${title}. Validez-la dans YouTube Studio.`
      : `Vidéo publiée automatiquement sur YouTube par les 9 agents : ${title}.`,
  );
  await updateLatestJobForUser(userId, "youtube_video", {
    status: "done",
    result: { videoId, title, draft, duration, qa },
  });
  return Response.json({ ok: true, postId: post.id, videoId, status: draft ? "ready" : "published" });
}
