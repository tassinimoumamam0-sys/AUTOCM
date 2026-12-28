"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { destroySession, requireUser } from "@/lib/auth";
import {
  addAsset,
  createPost,
  deleteAsset,
  deletePost,
  deleteUserAndData,
  disconnectAccount,
  getAsset,
  getPost,
  getSettings,
  log,
  saveSettings,
  setAccountActive,
  setAgentPaused,
  updateInboxItem,
  updatePost,
  updateUserProfile,
  getInboxItem,
  saveUserApiKeys,
} from "@/lib/data";
import { DEFAULT_SETTINGS, parseSettingsForm, settingsToInput } from "@/lib/defaults";
import { ensureDailyPlan, publishDuePosts, runAgentTick } from "@/lib/agent";
import { replyToComment, setYouTubeVideoPublic, socialConfigured } from "@/lib/social";
import { avatarFromForm } from "@/lib/avatar-form";
import type { Platform } from "@/lib/types";
import { isPlatform, isPlatformAvailable, parsePlatforms } from "@/lib/types";
import { bool, str, toInt, zonedTimeToUtc } from "@/lib/util";

async function dispatchPosts(userId: string): Promise<void> {
  await publishDuePosts(userId);
}

function safeNext(formData: FormData, fallback = "/app"): string {
  const value = str(formData.get("next"), fallback);
  return value.startsWith("/app") ? value : fallback;
}

function scheduledFrom(formData: FormData, timezone: string): string {
  const raw = str(formData.get("scheduled_at"));
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})$/.exec(raw);
  if (!match) return new Date(Date.now() + 3600_000).toISOString();
  return zonedTimeToUtc(match[1], match[2], timezone).toISOString();
}

function platformsFrom(formData: FormData): string {
  return formData
    .getAll("platforms")
    .map((p) => String(p))
    .filter((p) => isPlatform(p) && isPlatformAvailable(p))
    .join(",");
}

export async function toggleAgentPauseAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const paused = settings?.agent_paused !== 1;
  await setAgentPaused(user.id, paused);
  await log(user.id, "agent", paused ? "Agent mis en pause." : "Agent réactivé.", paused ? "warn" : "info");
  revalidatePath("/app");
  redirect(safeNext(formData));
}

export async function generateNowAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const result = await runAgentTick(user.id);
  revalidatePath("/app");
  revalidatePath("/app/calendar");
  const query = new URLSearchParams({
    generated: String(result.created),
    published: String(result.published),
    dispatched: result.youtubeDispatched ? "1" : "0",
  });
  if (result.youtubeReason) query.set("reason", result.youtubeReason);
  if (result.youtubeTitle) query.set("title", result.youtubeTitle.slice(0, 90));
  redirect(`/app?${query.toString()}`);
}

export async function approvePostAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = str(formData.get("id"));
  const post = await getPost(user.id, id);
  if (!post) redirect(safeNext(formData, "/app/calendar"));
  let meta: string | null = post.meta;
  let parsedMeta: Record<string, unknown> = {};
  try {
    parsedMeta = post.meta ? (JSON.parse(post.meta) as Record<string, unknown>) : {};
    meta = JSON.stringify({ ...parsedMeta, approvedByHuman: true }).slice(0, 4000);
  } catch {
    meta = JSON.stringify({ approvedByHuman: true });
  }

  // Vidéo déjà envoyée en privé sur YouTube (mode validation) : la validation la rend publique.
  const isPrivateYouTubeVideo =
    Boolean(post.provider_id) &&
    post.status === "ready" &&
    parsePlatforms(post.platforms).includes("youtube");
  if (isPrivateYouTubeVideo && post.provider_id) {
    const result = await setYouTubeVideoPublic(user.id, post.provider_id);
    if (result.ok) {
      await updatePost(user.id, id, {
        status: "published",
        needs_approval: 0,
        error: null,
        escalation_reason: null,
        published_at: new Date().toISOString(),
        meta,
      });
      await log(user.id, "publication", "Vidéo YouTube validée et publiée sur la chaîne.");
      revalidatePath("/app");
      revalidatePath("/app/calendar");
      revalidatePath("/app/inbox");
      redirect(safeNext(formData, "/app/calendar"));
    }
    await updatePost(user.id, id, { error: result.error ?? "Publication impossible.", meta });
    await log(
      user.id,
      "publication_error",
      `Publication de la vidéo YouTube impossible : ${result.error ?? "erreur inconnue"}`,
      "error",
    );
    revalidatePath("/app/calendar");
    redirect(safeNext(formData, "/app/calendar"));
  }

  await updatePost(user.id, id, {
    status: "scheduled",
    needs_approval: 0,
    error: null,
    escalation_reason: null,
    meta,
  });
  await log(user.id, "approval", "Publication validée.");
  await dispatchPosts(user.id);
  revalidatePath("/app");
  revalidatePath("/app/calendar");
  revalidatePath("/app/inbox");
  redirect(safeNext(formData, "/app/calendar"));
}

export async function rejectPostAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = str(formData.get("id"));
  const post = await getPost(user.id, id);
  if (!post) return;
  await updatePost(user.id, id, { status: "rejected", needs_approval: 0, provider_id: null });
  await log(user.id, "approval", "Publication rejetée.", "warn");
  revalidatePath("/app");
  revalidatePath("/app/calendar");
  redirect(safeNext(formData, "/app/calendar"));
}

export async function createPostAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const timezone = settings?.timezone || user.timezone;
  const content = str(formData.get("content"));
  if (!content) redirect("/app/calendar?error=content");
  const platforms = platformsFrom(formData);
  if (!platforms) redirect("/app/calendar?error=platforms");
  const assetId = str(formData.get("asset_id"));
  await createPost({
    userId: user.id,
    content,
    platforms,
    scheduledAt: scheduledFrom(formData, timezone),
    imageUrl: assetId ? `/api/assets/${assetId}` : null,
    status: "scheduled",
    origin: "manual",
    needsApproval: 0,
  });
  await log(user.id, "manual_post", "Publication ajoutée manuellement au calendrier.");
  await dispatchPosts(user.id);
  revalidatePath("/app/calendar");
  revalidatePath("/app");
  redirect("/app/calendar?saved=1");
}

export async function updatePostAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  const id = str(formData.get("id"));
  const post = await getPost(user.id, id);
  if (!post) redirect("/app/calendar");
  const content = str(formData.get("content"));
  const platforms = platformsFrom(formData);
  if (!content || !platforms) redirect("/app/calendar?error=content");
  const assetId = str(formData.get("asset_id"));
  await updatePost(user.id, id, {
    content,
    platforms,
    scheduled_at: scheduledFrom(formData, settings?.timezone || user.timezone),
    image_url: assetId ? `/api/assets/${assetId}` : null,
    status: "scheduled",
    needs_approval: 0,
    provider_id: null,
    provider_ids: null,
    error: null,
    escalation_reason: null,
    meta: JSON.stringify({ approvedByHuman: true }),
  });
  await log(user.id, "post_update", "Publication modifiée depuis le calendrier.");
  await dispatchPosts(user.id);
  revalidatePath("/app/calendar");
  revalidatePath("/app");
  redirect("/app/calendar?saved=1");
}

export async function deletePostAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = str(formData.get("id"));
  const post = await getPost(user.id, id);
  if (!post) redirect(safeNext(formData, "/app/calendar"));
  await deletePost(user.id, id);
  await log(user.id, "post_delete", "Publication supprimée.", "warn");
  revalidatePath("/app/calendar");
  revalidatePath("/app");
  redirect(safeNext(formData, "/app/calendar"));
}

export async function saveSettingsAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const existing = await getSettings(user.id);
  const base = existing ? settingsToInput(existing) : DEFAULT_SETTINGS;
  const input = parseSettingsForm(formData, base);
  if (!input.brand_name || !input.activity) redirect("/app/settings?error=missing");
  const avatar = await avatarFromForm(formData, user.id);
  if (avatar.error) redirect(`/app/settings?error=${avatar.error}`);
  if (avatar.assetId !== undefined) input.avatar_asset_id = avatar.assetId;
  await saveSettings(user.id, input);
  await log(user.id, "settings", "Réglages de l'agent mis à jour.");
  revalidatePath("/app/settings");
  revalidatePath("/app");
  redirect("/app/settings?saved=1");
}

export async function saveApiKeysAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const geminiRaw = str(formData.get("gemini_api_key"));
  const pixabayRaw = str(formData.get("pixabay_api_key"));
  const clearGemini = bool(formData.get("clear_gemini_api_key")) === 1;
  const clearPixabay = bool(formData.get("clear_pixabay_api_key")) === 1;
  const update: { gemini?: string | null; pixabay?: string | null } = {};
  if (clearGemini) update.gemini = null;
  else if (geminiRaw) update.gemini = geminiRaw;
  if (clearPixabay) update.pixabay = null;
  else if (pixabayRaw) update.pixabay = pixabayRaw;
  if (Object.keys(update).length > 0) {
    await saveUserApiKeys(user.id, update);
    await log(user.id, "settings", "Clés API personnelles mises à jour.");
  }
  revalidatePath("/app/settings");
  revalidatePath("/app");
  redirect("/app/settings?keys=saved");
}

export async function updateProfileAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const name = str(formData.get("name"));
  const timezone = str(formData.get("timezone"), user.timezone) || "Europe/Paris";
  await updateUserProfile(user.id, name, timezone);
  await log(user.id, "profile", "Profil mis à jour.");
  revalidatePath("/app/profile");
  redirect("/app/profile?saved=1");
}

export async function deleteAccountAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const confirm = str(formData.get("confirm")).toUpperCase();
  if (confirm !== "SUPPRIMER" && confirm !== "DELETE") {
    redirect("/app/profile?error=confirm");
  }
  await destroySession();
  await deleteUserAndData(user.id);
  redirect("/");
}

export async function uploadAssetAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) redirect("/app/library?error=file");
  const isImage = file.type.startsWith("image/");
  const isVideo = ["video/mp4", "video/quicktime", "video/webm"].includes(file.type);
  if (!isImage && !isVideo) redirect("/app/library?error=type");
  if (file.size > (isVideo ? 3 : 2) * 1024 * 1024) redirect("/app/library?error=size");
  const buffer = Buffer.from(await file.arrayBuffer());
  const dataUrl = `data:${file.type};base64,${buffer.toString("base64")}`;
  await addAsset({
    userId: user.id,
    name: str(formData.get("name")) || file.name || "Image",
    mime: file.type,
    dataUrl,
  });
  await log(user.id, "asset", "Nouvelle image ajoutée à la bibliothèque.");
  revalidatePath("/app/library");
  redirect("/app/library?saved=1");
}

export async function deleteAssetAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = str(formData.get("id"));
  const asset = await getAsset(user.id, id);
  if (!asset) return;
  await deleteAsset(user.id, id);
  await log(user.id, "asset_delete", "Image supprimée de la bibliothèque.", "warn");
  revalidatePath("/app/library");
  redirect("/app/library");
}

export async function disconnectAccountAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const platform = str(formData.get("platform"));
  if (!isPlatform(platform)) redirect("/app/accounts");
  await disconnectAccount(user.id, platform as Platform);
  await log(user.id, "account", `Réseau ${platform} déconnecté d'AutoCM.`, "warn");
  revalidatePath("/app/accounts");
  revalidatePath("/app");
  redirect("/app/accounts?disconnected=1");
}

export async function toggleAccountAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const platform = str(formData.get("platform"));
  if (!isPlatform(platform)) redirect("/app/accounts");
  await setAccountActive(user.id, platform as Platform, bool(formData.get("active")) === 1);
  await log(
    user.id,
    "account",
    `Réseau ${platform} ${bool(formData.get("active")) === 1 ? "réactivé" : "mis en pause"}.`,
  );
  revalidatePath("/app/accounts");
  redirect("/app/accounts");
}

export async function replyInboxAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = str(formData.get("id"));
  const reply = str(formData.get("reply"));
  const item = await getInboxItem(user.id, id);
  if (!item || !reply) redirect("/app/inbox");
  if (!socialConfigured() || !item.provider_ref) {
    await updateInboxItem(user.id, id, {
      reply,
      reason: "Envoi impossible : aucune API sociale n'est configurée ou le commentaire n'a pas d'identifiant.",
    });
    revalidatePath("/app/inbox");
    redirect("/app/inbox?error=send");
  }
  const sent = await replyToComment(user.id, item.platform, item.provider_ref, reply);
  if (!sent.ok) {
    await updateInboxItem(user.id, id, {
      reply,
      reason: `Envoi impossible : ${sent.error ?? "erreur inconnue"}`,
    });
    await log(
      user.id,
      "reply_error",
      `Réponse à ${item.author} non envoyée : ${sent.error ?? "erreur inconnue"}.`,
      "error",
    );
    revalidatePath("/app/inbox");
    redirect("/app/inbox?error=send");
  }
  await updateInboxItem(user.id, id, {
    status: "agent_replied",
    reply,
    handled_at: new Date().toISOString(),
  });
  await log(user.id, "reply", `Réponse envoyée à ${item.author}.`);
  revalidatePath("/app/inbox");
  revalidatePath("/app");
  redirect("/app/inbox?replied=1");
}

export async function ignoreInboxAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const id = str(formData.get("id"));
  const item = await getInboxItem(user.id, id);
  if (!item) redirect("/app/inbox");
  await updateInboxItem(user.id, id, { status: "ignored", handled_at: new Date().toISOString() });
  await log(user.id, "inbox", `Message de ${item.author} ignoré.`);
  revalidatePath("/app/inbox");
  redirect("/app/inbox");
}

export async function approveAndGenerateAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  await ensureDailyPlan(user.id, { force: true });
  await dispatchPosts(user.id);
  revalidatePath("/app");
  redirect(safeNext(formData));
}

export async function bumpPostsPerDayAction(formData: FormData): Promise<void> {
  const user = await requireUser();
  const settings = await getSettings(user.id);
  if (!settings) redirect("/app");
  const next = Math.min(20, Math.max(1, toInt(formData.get("value"), settings.posts_per_day)));
  await saveSettings(user.id, { ...settingsToInput(settings), posts_per_day: next });
  await log(user.id, "settings", `Nombre de publications par jour réglé à ${next}.`);
  revalidatePath("/app");
  revalidatePath("/app/settings");
  redirect(safeNext(formData));
}
