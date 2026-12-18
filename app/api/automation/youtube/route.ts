import { createPost, getActiveAccounts, getUserApiKeys, listSchedulableUsers, log, updatePost } from "@/lib/data";
import { freshYouTubeToken } from "@/lib/social";
import { nowIso } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

function authorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

/**
 * GET : liste des tâches vidéo pour le workflow GitHub Actions.
 * Renvoie le jeton YouTube rafraîchi et les réglages de marque de chaque utilisateur connecté.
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
      jobs.push({
        userId: user.id,
        brand: {
          name: settings.brand_name,
          activity: settings.activity,
          description: settings.description,
          audience: settings.audience,
          tone: settings.tone,
          language: settings.language,
          topics: settings.topics,
          bannedWords: settings.banned_words,
          goal: settings.goal,
          hashtags: settings.hashtags === 1,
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
      });
    }
    return Response.json({ ok: true, jobs, at: nowIso() });
  } catch (error) {
    console.error("youtube jobs failed", error);
    return Response.json({ ok: false, error: "jobs_failed" }, { status: 500 });
  }
}

/**
 * POST : retour du workflow GitHub Actions après publication (ou échec).
 * Enregistre la vidéo publiée dans le calendrier et les statistiques.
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
  const ok = body.ok === true;
  if (!ok) {
    const error = typeof body.error === "string" ? body.error.slice(0, 500) : "erreur inconnue";
    await log(userId, "youtube_auto_error", `Automatisation YouTube échouée : ${error}.`, "error");
    return Response.json({ ok: true });
  }
  const videoId = typeof body.videoId === "string" ? body.videoId : "";
  if (!videoId) return Response.json({ ok: false, error: "missing_video_id" }, { status: 400 });
  const title = typeof body.title === "string" && body.title ? body.title.slice(0, 300) : "Vidéo YouTube";
  const description = typeof body.description === "string" ? body.description.slice(0, 4000) : "";
  const when = nowIso();
  const post = await createPost({
    userId,
    content: description ? `${title}\n\n${description}` : title,
    platforms: "youtube",
    scheduledAt: when,
    status: "published",
    origin: "agent",
    needsApproval: 0,
    demo: 0,
  });
  await updatePost(userId, post.id, {
    status: "published",
    published_at: when,
    provider_id: videoId,
    provider_ids: JSON.stringify({ youtube: videoId }),
  });
  await log(userId, "youtube_auto", `Vidéo publiée automatiquement sur YouTube : ${title}.`);
  return Response.json({ ok: true, postId: post.id });
}
