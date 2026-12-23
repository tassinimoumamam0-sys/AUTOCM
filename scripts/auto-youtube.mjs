#!/usr/bin/env node
/**
 * AutoCM — Automatisation vidéo YouTube 100 % cloud (GitHub Actions).
 * Pipeline 9 agents (scripts/agents/orchestrator.mjs) :
 *   veille RSS → scénario rétention (durée exacte) → visuels Nova → miniature →
 *   voix neuronale → montage FFmpeg (Ken Burns, xfade, sous-titres) → SEO → QA anti-retrait →
 *   publication YouTube (ou dry-run / brouillon privé).
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { runVideoPipeline, summarizeVideoResult } from "./agents/orchestrator.mjs";
import { renderVideo } from "./agents/render-worker.mjs";

const APP_URL = (process.env.APP_URL || "https://autocm-three.vercel.app").replace(/\/$/, "");
const CRON_SECRET = (process.env.CRON_SECRET || "").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const AUTOCM_USER_ID = (process.env.AUTOCM_USER_ID || "").trim();
const AUTOCM_DURATION = Number(process.env.AUTOCM_DURATION || 0) || 0;
const AUTOCM_ASPECT = (process.env.AUTOCM_ASPECT || "").trim();
const AUTOCM_MODE = (process.env.AUTOCM_MODE || "").trim();
const AUTOCM_DRY_RUN = (process.env.AUTOCM_DRY_RUN || "").trim();

function log(line) {
  console.log(`[autocm] ${line}`);
}

async function reportResult(payload) {
  try {
    const res = await fetch(`${APP_URL}/api/automation/youtube`, {
      method: "POST",
      headers: { Authorization: `Bearer ${CRON_SECRET}`, "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) console.warn(`Rapport Vercel refusé (${res.status})`);
  } catch (error) {
    console.warn(`Rapport Vercel impossible : ${error instanceof Error ? error.message : error}`);
  }
}

/* ---------- Publication YouTube (vidéo + miniature) ---------- */

async function uploadYouTube(token, videoPath, { title, description, tags, visibility }) {
  const metadata = {
    snippet: {
      title: String(title || "Publication AutoCM").slice(0, 100),
      description: String(description || "").slice(0, 4900),
      tags: (tags || []).slice(0, 10),
      categoryId: "22",
    },
    status: {
      privacyStatus: visibility === "private" ? "private" : "public",
      selfDeclaredMadeForKids: false,
    },
  };
  const boundary = `autocm${Date.now().toString(36)}`;
  const head = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n--${boundary}\r\nContent-Type: video/mp4\r\n\r\n`,
    "utf8",
  );
  const tail = Buffer.from(`\r\n--${boundary}--`, "utf8");
  const body = Buffer.concat([head, fs.readFileSync(videoPath), tail]);
  const res = await fetch(
    "https://www.googleapis.com/upload/youtube/v3/videos?uploadType=multipart&part=snippet,status",
    {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": `multipart/related; boundary=${boundary}` },
      body,
      signal: AbortSignal.timeout(600_000),
    },
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok || typeof data.id !== "string") {
    const message = data?.error?.message || JSON.stringify(data).slice(0, 300);
    throw new Error(`YouTube a refusé l'envoi (${res.status}) : ${message}`);
  }
  return data.id;
}

async function uploadThumbnail(token, videoId, pngPath) {
  if (!pngPath || !fs.existsSync(pngPath)) return false;
  try {
    const res = await fetch(
      `https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${encodeURIComponent(videoId)}`,
      {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "image/png" },
        body: fs.readFileSync(pngPath),
        signal: AbortSignal.timeout(60_000),
      },
    );
    if (!res.ok) {
      console.warn(`Miniature refusée par YouTube (${res.status})`);
      return false;
    }
    return true;
  } catch (error) {
    console.warn(`Miniature non envoyée : ${error instanceof Error ? error.message : error}`);
    return false;
  }
}

/* ---------- Traitement d'un job ---------- */

async function handleJob(job) {
  const brand = job.brand || {};
  const dryRun = AUTOCM_DRY_RUN === "1" || brand.dryRun === true;
  const durationSeconds = AUTOCM_DURATION || brand.videoDuration || 60;
  const aspect = AUTOCM_ASPECT || brand.videoAspect || "";
  const mode = AUTOCM_MODE || brand.mode || "validation";
  const geminiKey = String(job.aiKeys?.gemini || GEMINI_API_KEY || "").trim();
  const allowPaidImages =
    !dryRun && process.env.AGENTS_ALLOW_PAID_IMAGES !== "0" && process.env.IMAGE_PROVIDER !== "local";
  const started = Date.now();

  log(
    `Job ${job.userId} : ${durationSeconds} s, format ${aspect || "défaut"}, mode ${mode}${dryRun ? ", DRY-RUN" : ""}`,
  );

  const result = await runVideoPipeline({
    brand: { ...brand, mode, avatar_data_url: brand.avatarDataUrl || "" },
    platform: "youtube",
    durationSeconds,
    aspect,
    style: brand.imageStyle || "photorealiste",
    apiKey: geminiKey,
    imageApiKey: geminiKey,
    dryRun,
    recentTexts: Array.isArray(job.recentTexts) ? job.recentTexts : [],
    recentHashes: Array.isArray(job.recentHashes) ? job.recentHashes : [],
    allowPaidImages,
    log,
  });

  if (!result.ok) {
    const blocked = result.status === "blocked";
    log(`Arrêt (${result.status}) : ${result.error}`);
    await reportResult({
      userId: job.userId,
      ok: false,
      status: blocked ? "draft" : "failed",
      error: result.error || "échec du pipeline",
      title: result.script?.title || "",
      description: result.script?.description || "",
      dryRun,
      qa: result.qa ? { verdict: result.qa.verdict, score: result.qa.score, reasons: result.qa.reasons, warnings: result.qa.warnings } : null,
      summary: summarizeVideoResult(result),
    });
    return;
  }

  if (dryRun) {
    log(`Dry-run terminé : QA ${result.qa.verdict} (${result.qa.score}), ${result.spec.durationSeconds} s, aucune publication.`);
    await reportResult({
      userId: job.userId,
      ok: true,
      status: "dry_run",
      dryRun: true,
      title: result.script.title,
      description: result.script.description,
      duration: result.spec.durationSeconds,
      qa: { verdict: result.qa.verdict, score: result.qa.score, reasons: [], warnings: result.qa.warnings },
      summary: summarizeVideoResult(result),
    });
    return;
  }

  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "autocm-video-"));
  try {
    const rendered = renderVideo({ result, workDir, log });
    const token = job.youtube?.accessToken;
    if (!token) throw new Error("Jeton YouTube manquant : reconnectez la chaîne YouTube.");
    const videoId = await uploadYouTube(token, rendered.finalPath, {
      title: result.seo.title,
      description: result.seo.description,
      tags: result.seo.tags,
      visibility: result.publishPlan.visibility,
    });
    const thumbnailSent = await uploadThumbnail(token, videoId, rendered.thumbnailPath);
    log(`Publiée : https://www.youtube.com/watch?v=${videoId} (${Math.round((Date.now() - started) / 1000)} s)`);
    await reportResult({
      userId: job.userId,
      ok: true,
      status: result.publishPlan.draft ? "ready" : "published",
      draft: result.publishPlan.draft,
      videoId,
      title: result.seo.title,
      description: result.seo.description,
      duration: rendered.duration,
      thumbnailSent,
      qa: { verdict: result.qa.verdict, score: result.qa.score, reasons: [], warnings: result.qa.warnings },
      summary: summarizeVideoResult(result),
    });
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

async function main() {
  if (!CRON_SECRET) throw new Error("CRON_SECRET manquant");
  const res = await fetch(`${APP_URL}/api/automation/youtube`, {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Lecture des tâches impossible (${res.status})`);
  const data = await res.json();
  const allJobs = Array.isArray(data.jobs) ? data.jobs : [];
  const jobs = AUTOCM_USER_ID ? allJobs.filter((job) => job.userId === AUTOCM_USER_ID) : allJobs;
  log(`${jobs.length} tâche(s) vidéo`);
  if (jobs.length === 0) {
    if (AUTOCM_USER_ID) {
      await reportResult({
        userId: AUTOCM_USER_ID,
        ok: false,
        status: "failed",
        error: "Aucune tâche vidéo disponible : chaîne YouTube non connectée, inactive ou jeton manquant.",
      });
    }
    return;
  }

  let failures = 0;
  for (const job of jobs) {
    try {
      await handleJob(job);
    } catch (error) {
      failures += 1;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Échec pour ${job.userId} : ${message}`);
      await reportResult({ userId: job.userId, ok: false, status: "failed", error: message.slice(0, 600) });
    }
  }
  if (failures === jobs.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
