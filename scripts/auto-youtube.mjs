#!/usr/bin/env node
/**
 * AutoCM — Automatisation vidéo YouTube 100 % cloud (GitHub Actions).
 *
 * 1. Récupère les tâches depuis Vercel (/api/automation/youtube, protégé par CRON_SECRET).
 * 2. Génère un script de 2 à 3 minutes en scènes avec Google Gemini.
 * 3. Crée la voix off (edge-tts, repli espeak-ng).
 * 4. Récupère des visuels gratuits (Pixabay) ou un fond dégradé.
 * 5. Assemble une vidéo MP4 1920x1080 avec FFmpeg.
 * 6. Publie la vidéo sur YouTube Data API v3.
 * 7. Renvoie le résultat à Vercel pour le calendrier et les statistiques.
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const APP_URL = (process.env.APP_URL || "https://autocm-three.vercel.app").replace(/\/$/, "");
const CRON_SECRET = (process.env.CRON_SECRET || "").trim();
const GEMINI_API_KEY = (process.env.GEMINI_API_KEY || "").trim();
const GEMINI_MODEL = (process.env.GEMINI_MODEL || "gemini-3.5-flash-lite").trim();
// Modèles de repli si le modèle configuré n'existe plus (erreur 404).
const GEMINI_FALLBACK_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash"];
const PIXABAY_API_KEY = (process.env.PIXABAY_API_KEY || "").trim();
// Entrées workflow_dispatch fournies par l'application (script déjà généré par Gemini).
const AUTOCM_USER_ID = (process.env.AUTOCM_USER_ID || "").trim();
const AUTOCM_TOPIC = (process.env.AUTOCM_TOPIC || "").trim();
const AUTOCM_SCRIPT_B64 = (process.env.AUTOCM_SCRIPT_B64 || "").trim();

function run(cmd, args, timeout = 180_000) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    timeout,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw new Error(`${cmd}: ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${cmd} a échoué (${result.status}) : ${(result.stderr || "").slice(-800)}`);
  }
  return (result.stdout || "").trim();
}

function mediaDuration(file) {
  const out = run("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=nw=1:nk=1",
    file,
  ], 30_000);
  const value = Number(out);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Durée illisible pour ${file}`);
  return value;
}

function stripBanned(text, bannedWords) {
  let out = text;
  for (const word of bannedWords) {
    const w = String(word || "").trim();
    if (!w) continue;
    out = out.split(w).join("");
  }
  return out;
}

/* ---------- 1. Script généré par Gemini ---------- */

function parseJsonResponse(text) {
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1));
    }
    throw new Error("Réponse Gemini illisible");
  }
}

function parseProvidedScript() {
  if (!AUTOCM_SCRIPT_B64) return null;
  let decoded;
  try {
    decoded = Buffer.from(AUTOCM_SCRIPT_B64, "base64").toString("utf8");
  } catch {
    throw new Error("Script fourni illisible (base64 invalide)");
  }
  const parsed = parseJsonResponse(decoded);
  const title = String(parsed.title || "").trim().slice(0, 100);
  const description = String(parsed.description || "").trim().slice(0, 4900) || title;
  const tags = (Array.isArray(parsed.tags) ? parsed.tags : [])
    .map((tag) => String(tag || "").trim())
    .filter(Boolean)
    .slice(0, 10);
  const scenes = (Array.isArray(parsed.scenes) ? parsed.scenes : [])
    .map((scene) => ({
      narration: String(scene?.narration || "").trim(),
      visualQuery: String(scene?.visual_query || scene?.visualQuery || "business").trim(),
    }))
    .filter((scene) => scene.narration.length > 20)
    .slice(0, 12);
  if (!title || scenes.length < 3) {
    throw new Error("Script fourni incomplet (titre ou scènes manquants)");
  }
  return {
    topic: String(parsed.topic || AUTOCM_TOPIC || "").trim(),
    title,
    description,
    tags,
    scenes,
  };
}

async function generateScript(job, apiKey = "") {
  const geminiKey = String(apiKey || "").trim();
  if (!geminiKey) {
    throw new Error("Clé API Gemini manquante pour ce compte : ajoutez-la dans AutoCM, Réglages › Clés API.");
  }
  const brand = job.brand || {};
  const langName = brand.language === "en" ? "English" : "French";
  const bannedWords = String(brand.bannedWords || "")
    .split(/[,;\n]/)
    .map((w) => w.trim())
    .filter(Boolean);
  const system = `You write YouTube video scripts for the brand "${brand.name || "AutoCM"}".
Write in ${langName}. Tone: ${brand.tone || "professionnel"}. Main goal: ${brand.goal || "notoriete"}.
Brand activity: ${brand.activity || ""}. Description: ${brand.description || ""}.
Target audience: ${brand.audience || ""}. Allowed topics: ${brand.topics || brand.activity || ""}.
Forbidden words: ${brand.bannedWords || "none"}.
Hard rules: NEVER invent prices, promotions, dates, statistics, awards, addresses, partnerships or facts.
Use only the brand context above. Keep each scene concrete, simple and useful.
The whole narration must last 2 to 3 minutes when read aloud: 7 to 9 scenes, each scene 35 to 50 words, total 350 to 430 words.`;

  const prompt = `Create one ${langName} YouTube video for "${brand.name || "AutoCM"}".
Respond with ONLY a JSON object with this exact shape:
{
  "title": "video title, max 90 characters, no clickbait",
  "description": "2 to 4 sentences describing the video, then up to 3 relevant hashtags",
  "tags": ["5 to 8 short tags"],
  "scenes": [
    { "narration": "35 to 50 words read by the voice-over", "visual_query": "2 to 4 English keywords for a free stock video or photo" }
  ]
}
Use 7 to 9 scenes. Give each visual_query in English, concrete and filmable (e.g. "team working office", "city sunrise timelapse").`;

  const models = [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS].filter(
    (m, i, all) => m && all.indexOf(m) === i,
  );
  let response = null;
  let detail = "";
  for (const model of models) {
    response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": geminiKey,
        },
        body: JSON.stringify({
          system_instruction: { parts: [{ text: system }] },
          contents: [{ role: "user", parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0.75,
            maxOutputTokens: 8192,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(120_000),
      },
    );
    if (response.ok) break;
    detail = (await response.text().catch(() => "")).slice(0, 400);
    // Modèle retiré ou inconnu : essayer le suivant. Autre refus : arrêter.
    if (response.status !== 404 && response.status !== 400) break;
  }
  if (!response || !response.ok) {
    throw new Error(`Gemini a refusé la génération (${response ? response.status : 0}) : ${detail}`);
  }
  const data = await response.json();
  const text = (data.candidates?.[0]?.content?.parts || [])
    .map((part) => (typeof part.text === "string" ? part.text : ""))
    .join("")
    .trim();
  if (!text) throw new Error("Gemini a renvoyé une réponse vide");

  const parsed = parseJsonResponse(text);
  const title = stripBanned(String(parsed.title || "").trim(), bannedWords).slice(0, 100) || "AutoCM";
  const description =
    stripBanned(String(parsed.description || "").trim(), bannedWords).slice(0, 4900) || title;
  const tags = (Array.isArray(parsed.tags) ? parsed.tags : [])
    .map((t) => String(t || "").trim())
    .filter(Boolean)
    .slice(0, 10);
  const scenes = (Array.isArray(parsed.scenes) ? parsed.scenes : [])
    .map((scene) => ({
      narration: stripBanned(String(scene?.narration || "").trim(), bannedWords),
      visualQuery: String(scene?.visual_query || scene?.visualQuery || brand.activity || "business").trim(),
    }))
    .filter((scene) => scene.narration.length > 20)
    .slice(0, 12);
  if (scenes.length < 3) throw new Error("Script Gemini trop court (moins de 3 scènes)");
  return { title, description, tags, scenes };
}

/* ---------- 2. Voix off ---------- */

function synthesizeSpeech(text, outBase, language) {
  const voice = language === "en" ? "en-US-AriaNeural" : "fr-FR-DeniseNeural";
  const mp3 = `${outBase}.mp3`;
  try {
    run("edge-tts", ["--voice", voice, "--text", text, "--write-media", mp3], 120_000);
    if (fs.existsSync(mp3) && fs.statSync(mp3).size > 1500) return mp3;
    console.warn("edge-tts a produit un fichier vide, repli sur espeak-ng");
  } catch (error) {
    console.warn(`edge-tts indisponible (${error.message}), repli sur espeak-ng`);
  }
  const wav = `${outBase}.wav`;
  run("espeak-ng", ["-v", language === "en" ? "en" : "fr", "-s", "150", "-w", wav, text], 120_000);
  if (!fs.existsSync(wav) || fs.statSync(wav).size < 1000) {
    throw new Error("Synthèse vocale impossible (edge-tts et espeak-ng ont échoué)");
  }
  return wav;
}

/* ---------- 3. Visuels gratuits (Pixabay) ---------- */

async function downloadTo(url, dest) {
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) return false;
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length < 20_000) return false;
  fs.writeFileSync(dest, buf);
  return true;
}

async function fetchVisual(query, dir, apiKey = "") {
  const pixabayKey = String(apiKey || "").trim();
  if (!pixabayKey) return { type: "color", path: null };
  const cleanQuery = query.replace(/[^\p{L}\p{N}\s-]/gu, " ").trim().slice(0, 80) || "business";
  try {
    const videoRes = await fetch(
      `https://pixabay.com/api/videos/?key=${encodeURIComponent(pixabayKey)}&q=${encodeURIComponent(cleanQuery)}&video_type=all&orientation=horizontal&min_width=1280&min_height=720&per_page=20`,
      { signal: AbortSignal.timeout(25_000) },
    );
    if (videoRes.ok) {
      const data = await videoRes.json();
      if (!videoRes.ok) throw new Error(`Pixabay vidéos: HTTP ${videoRes.status}`);
      const videos = Array.isArray(data.hits) ? data.hits : [];
      for (const video of videos) {
        const files = (Array.isArray(video.videos) ? Object.values(video.videos) : []).filter(
          (f) => f && typeof f.url === "string" && (Number(f.width) || 0) >= 1280 && (Number(f.height) || 0) >= 720,
        );
        files.sort((a, b) => Math.abs(Number(b.width) - 1920) - Math.abs(Number(a.width) - 1920));
        const best = files[0];
        if (!best) continue;
        const dest = path.join(dir, "visual.mp4");
        if (await downloadTo(best.url, dest)) return { type: "video", path: dest };
      }
    }

    const photoRes = await fetch(
      `https://pixabay.com/api/?key=${encodeURIComponent(pixabayKey)}&q=${encodeURIComponent(cleanQuery)}&image_type=photo&orientation=horizontal&min_width=1280&min_height=720&per_page=20`,
      { signal: AbortSignal.timeout(25_000) },
    );
    if (photoRes.ok) {
      const data = await photoRes.json();
      const photos = Array.isArray(data.hits) ? data.hits : [];
      for (const photo of photos) {
        const link =
          photo?.fullHDURL || photo?.imageURL || photo?.largeImageURL || photo?.webformatURL;
        if (typeof link !== "string") continue;
        const dest = path.join(dir, "visual.jpg");
        if (await downloadTo(link, dest)) return { type: "image", path: dest };
      }
    }
  } catch (error) {
    console.warn(`Pixabay indisponible pour « ${cleanQuery} » : ${error.message}`);
  }
  return { type: "color", path: null };
}

/* ---------- 4. Assemblage FFmpeg ---------- */

function buildScene(audioPath, duration, visual, outPath, index) {
  const seconds = Math.max(1.5, duration).toFixed(3);
  const scaleFilter =
    "scale=1920:1080:force_original_aspect_ratio=increase,crop=1920:1080,fps=30,format=yuv420p";
  const outputArgs = [
    "-t",
    seconds,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-crf",
    "23",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-c:a",
    "aac",
    "-b:a",
    "160k",
    "-ar",
    "44100",
    "-ac",
    "2",
    "-shortest",
    outPath,
  ];
  if (visual.type === "video") {
    run("ffmpeg", [
      "-y",
      "-stream_loop",
      "-1",
      "-i",
      visual.path,
      "-i",
      audioPath,
      "-vf",
      scaleFilter,
      ...outputArgs,
    ]);
  } else if (visual.type === "image") {
    run("ffmpeg", [
      "-y",
      "-loop",
      "1",
      "-i",
      visual.path,
      "-i",
      audioPath,
      "-vf",
      scaleFilter,
      ...outputArgs,
    ]);
  } else {
    const lavfi = `gradients=s=1920x1080:c0=0x0f172a:c1=0x1d4ed8:d=${Math.max(2, Math.ceil(duration))}:speed=0.01`;
    run("ffmpeg", [
      "-y",
      "-f",
      "lavfi",
      "-i",
      lavfi,
      "-i",
      audioPath,
      "-vf",
      "fps=30,format=yuv420p",
      ...outputArgs,
    ]);
  }
}

/* ---------- 5. Envoi YouTube ---------- */

async function uploadYouTube(token, videoPath, title, description, tags) {
  const metadata = {
    snippet: {
      title: title.slice(0, 100),
      description: description.slice(0, 4900),
      tags: tags.slice(0, 10),
      categoryId: "22",
    },
    status: {
      privacyStatus: "public",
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
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": `multipart/related; boundary=${boundary}`,
      },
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

/* ---------- 6. Production complète ---------- */

async function produceVideo(job, workDir, providedScript = null) {
  const language = job.brand?.language === "en" ? "en" : "fr";
  const aiKeys = job.aiKeys || {};
  const geminiKey = String(aiKeys.gemini || GEMINI_API_KEY || "").trim();
  const pixabayKey = String(aiKeys.pixabay || PIXABAY_API_KEY || "").trim();
  const script = providedScript || (await generateScript(job, geminiKey));
  console.log(
    `Script${providedScript ? " (fourni par AutoCM)" : " (Gemini)"} : ${script.scenes.length} scènes — ${script.title}`,
  );

  const sceneFiles = [];
  let totalDuration = 0;
  for (let i = 0; i < script.scenes.length; i += 1) {
    const scene = script.scenes[i];
    const sceneDir = path.join(workDir, `scene-${i}`);
    fs.mkdirSync(sceneDir, { recursive: true });
    const audioPath = synthesizeSpeech(scene.narration, path.join(sceneDir, "voice"), language);
    const duration = mediaDuration(audioPath);
    totalDuration += duration;
    const visual = await fetchVisual(scene.visualQuery, sceneDir, pixabayKey);
    const outPath = path.join(sceneDir, `scene-${i}.mp4`);
    buildScene(audioPath, duration, visual, outPath, i);
    sceneFiles.push(outPath);
    console.log(`Scène ${i + 1}/${script.scenes.length} : ${duration.toFixed(1)} s (${visual.type})`);
  }

  const listPath = path.join(workDir, "scenes.txt");
  fs.writeFileSync(
    listPath,
    sceneFiles.map((file) => `file '${file.replace(/\\/g, "/").replace(/'/g, "'\\''")}'`).join("\n"),
  );
  const concatPath = path.join(workDir, "concat.mp4");
  run("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", listPath, "-c", "copy", concatPath], 180_000);
  const finalPath = path.join(workDir, "final.mp4");
  run("ffmpeg", ["-y", "-i", concatPath, "-c", "copy", "-movflags", "+faststart", finalPath], 180_000);
  if (!fs.existsSync(finalPath) || fs.statSync(finalPath).size < 100_000) {
    throw new Error("Vidéo finale vide ou invalide");
  }
  console.log(`Vidéo assemblée : ${totalDuration.toFixed(0)} s, ${(fs.statSync(finalPath).size / 1_048_576).toFixed(1)} Mo`);

  const videoId = await uploadYouTube(
    job.youtube.accessToken,
    finalPath,
    script.title,
    script.description,
    script.tags,
  );
  return { videoId, title: script.title, description: script.description, duration: totalDuration };
}

async function reportResult(payload) {
  try {
    const res = await fetch(`${APP_URL}/api/automation/youtube`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${CRON_SECRET}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) console.warn(`Rapport Vercel refusé (${res.status})`);
  } catch (error) {
    console.warn(`Rapport Vercel impossible : ${error.message}`);
  }
}

async function main() {
  if (!CRON_SECRET) throw new Error("CRON_SECRET manquant");
  // La clé Gemini vient de la clé personnelle de l'utilisateur (job.aiKeys) ou de la clé du serveur.

  const res = await fetch(`${APP_URL}/api/automation/youtube`, {
    headers: { Authorization: `Bearer ${CRON_SECRET}` },
    signal: AbortSignal.timeout(30_000),
  });
  if (!res.ok) throw new Error(`Lecture des tâches impossible (${res.status})`);
  const data = await res.json();
  const allJobs = Array.isArray(data.jobs) ? data.jobs : [];
  const jobs = AUTOCM_USER_ID ? allJobs.filter((job) => job.userId === AUTOCM_USER_ID) : allJobs;
  console.log(`AutoCM : ${jobs.length} tâche(s) YouTube`);
  if (jobs.length === 0) {
    if (AUTOCM_USER_ID) {
      await reportResult({
        userId: AUTOCM_USER_ID,
        ok: false,
        error: "Aucune tâche YouTube disponible : chaîne YouTube non connectée, inactive ou jeton manquant.",
      });
    }
    return;
  }

  let providedScript = null;
  if (AUTOCM_SCRIPT_B64) {
    try {
      providedScript = parseProvidedScript();
      console.log(`Sujet fourni : ${providedScript.topic || AUTOCM_TOPIC || "sujet AutoCM"}`);
    } catch (error) {
      console.warn(`Script fourni ignoré (${error.message}), génération par Gemini dans le workflow`);
      providedScript = null;
    }
  }

  let failures = 0;
  for (const job of jobs) {
    const workDir = fs.mkdtempSync(path.join(os.tmpdir(), "autocm-yt-"));
    try {
      const result = await produceVideo(job, workDir, providedScript);
      await reportResult({
        userId: job.userId,
        ok: true,
        videoId: result.videoId,
        title: result.title,
        description: result.description,
      });
      console.log(`Publiée : https://www.youtube.com/watch?v=${result.videoId}`);
    } catch (error) {
      failures += 1;
      const message = error instanceof Error ? error.message : String(error);
      console.error(`Échec pour ${job.userId} : ${message}`);
      await reportResult({ userId: job.userId, ok: false, error: message.slice(0, 500) });
    } finally {
      fs.rmSync(workDir, { recursive: true, force: true });
    }
  }
  if (failures === jobs.length) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
