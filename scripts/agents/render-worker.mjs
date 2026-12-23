/**
 * Worker de rendu (GitHub Actions) : voix neuronale, images, montage FFmpeg, sous-titres, miniature.
 * Appelé par scripts/auto-youtube.mjs après l'orchestrateur (et le contrôle QA).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { buildFinalFfmpegArgs, kenBurnsFilter } from "./editor.mjs";

export function run(cmd, args, { timeout = 300_000, cwd, input } = {}) {
  const result = spawnSync(cmd, args, {
    encoding: "utf8",
    timeout,
    cwd,
    input,
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.error) throw new Error(`${cmd} : ${result.error.message}`);
  if (result.status !== 0) {
    throw new Error(`${cmd} a échoué (${result.status}) : ${(result.stderr || result.stdout || "").slice(-700)}`);
  }
  return (result.stdout || "").trim();
}

export function commandExists(cmd) {
  const probe = spawnSync(cmd, ["--version"], { encoding: "utf8", timeout: 15_000 });
  return !probe.error && probe.status === 0;
}

export function probeDuration(file) {
  const out = run(
    "ffprobe",
    ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
    { timeout: 30_000 },
  );
  const value = Number(out);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`Durée illisible pour ${path.basename(file)}`);
  return value;
}

function dataUrlToFile(dataUrl, dest) {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(String(dataUrl || ""));
  if (!match) throw new Error(`Visuel invalide pour ${path.basename(dest)}`);
  fs.writeFileSync(dest, Buffer.from(match[2], "base64"));
  return dest;
}

/**
 * Synthèse vocale neuronale : edge-tts en priorité, Piper en repli si configuré.
 * espeak-ng (robotique) n'est utilisé que si TTS_ALLOW_FALLBACK=espeak (désactivé par défaut).
 */
export function synthesizeSceneAudio(scenePlan, outBase, plan = {}) {
  const text = String(scenePlan.text || "").trim();
  if (!text) throw new Error(`Scène ${scenePlan.index + 1} : texte de voix vide`);
  const voice = scenePlan.voice || plan.voice || "fr-FR-DeniseNeural";
  const rate = scenePlan.rate || "+0%";
  const mp3 = `${outBase}.mp3`;
  try {
    run("edge-tts", ["--voice", voice, "--rate", rate, "--text", text, "--write-media", mp3], { timeout: 120_000 });
    if (fs.existsSync(mp3) && fs.statSync(mp3).size > 1500) return mp3;
    throw new Error("fichier edge-tts vide");
  } catch (edgeError) {
    // Repli 1 : Piper (voix neuronale locale open-source).
    if (plan.fallbackEngine === "piper" && process.env.PIPER_MODEL) {
      try {
        const wav = `${outBase}.piper.wav`;
        run("piper", ["--model", process.env.PIPER_MODEL, "--output_file", wav], { input: text, timeout: 180_000 });
        if (fs.existsSync(wav) && fs.statSync(wav).size > 1000) return wav;
      } catch {
        // Passe au repli suivant.
      }
    }
    // Repli 2 : voix robotique seulement si explicitement autorisée.
    if (plan.allowRoboticFallback) {
      const wav = `${outBase}.espeak.wav`;
      const lang = plan.language === "en" ? "en" : "fr";
      run("espeak-ng", ["-v", lang, "-s", "150", "-w", wav, text], { timeout: 120_000 });
      if (fs.existsSync(wav) && fs.statSync(wav).size > 1000) return wav;
    }
    throw new Error(
      `Voix neuronale indisponible (${edgeError.message}). Activez TTS_FALLBACK=piper (voix locale) — la voix robotique espeak reste désactivée.`,
    );
  }
}

/** Cale l'audio sur la durée exacte de la scène (silence ajouté ou coupe). */
export function normalizeAudio(input, duration, output) {
  run("ffmpeg", [
    "-y",
    "-i", input,
    "-af", "apad",
    "-t", Number(duration).toFixed(3),
    "-ar", "44100",
    "-ac", "2",
    output,
  ]);
  return output;
}

export function renderVideoClip({ imagePath, duration, width, height, fps, index, output }) {
  const kb = kenBurnsFilter({ width, height, fps, duration, index });
  run("ffmpeg", [
    "-y",
    "-loop", "1",
    "-framerate", String(fps),
    "-t", Number(duration).toFixed(3),
    "-i", imagePath,
    "-vf", kb.filter,
    "-an",
    "-t", Number(duration).toFixed(3),
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "22",
    "-pix_fmt", "yuv420p",
    "-r", String(fps),
    output,
  ]);
  return output;
}

export function convertSvgToPng(svg, pngPath, workDir) {
  const svgPath = path.join(workDir, `${path.basename(pngPath, ".png")}.svg`);
  fs.writeFileSync(svgPath, String(svg || ""), "utf8");
  if (!commandExists("rsvg-convert")) return null;
  try {
    run("rsvg-convert", [svgPath, "-o", pngPath], { timeout: 60_000 });
    return fs.existsSync(pngPath) && fs.statSync(pngPath).size > 1000 ? pngPath : null;
  } catch {
    return null;
  }
}

/**
 * Rend la vidéo complète : clips Ken Burns, audios calés, xfade, sous-titres ASS, durée exacte.
 * @returns {{finalPath: string, thumbnailPath: string|null, duration: number, targetDuration: number}}
 */
export function renderVideo({ result, workDir, log = () => {} }) {
  const { editPlan, visuals, voicePlan } = result;
  const spec = result.spec;
  const subtitleFile = "subtitles.ass";
  fs.writeFileSync(path.join(workDir, subtitleFile), editPlan.subtitle.ass, "utf8");

  const clipFiles = [];
  const audioFiles = [];
  for (let i = 0; i < editPlan.clips.length; i += 1) {
    const clip = editPlan.clips[i];
    const scene = result.script.scenes[i];
    const visual = visuals[i];
    if (!visual?.dataUrl) throw new Error(`Visuel manquant pour la scène ${i + 1}`);
    const ext = String(visual.mime || "image/png").includes("jpeg") ? "jpg" : "png";
    const imagePath = dataUrlToFile(visual.dataUrl, path.join(workDir, `scene-${i}.${ext}`));
    const rawAudio = synthesizeSceneAudio(voicePlan.scenes[i] || { index: i, text: scene.narration, rate: "+0%" }, path.join(workDir, `tts-${i}`), voicePlan);
    const audioPath = normalizeAudio(rawAudio, scene.duration, path.join(workDir, `voice-${i}.wav`));
    const clipPath = renderVideoClip({
      imagePath,
      duration: clip.renderDuration,
      width: spec.width,
      height: spec.height,
      fps: spec.fps,
      index: i,
      output: path.join(workDir, `clip-${i}.mp4`),
    });
    clipFiles.push(path.basename(clipPath));
    audioFiles.push(path.basename(audioPath));
    log(`Scène ${i + 1}/${editPlan.clips.length} : ${scene.duration.toFixed(1)} s (${clip.motion}, ${visual.source})`);
  }

  const finalName = "final.mp4";
  const args = buildFinalFfmpegArgs({
    plan: editPlan,
    clipFiles,
    audioFiles,
    subtitleFile,
    outputPath: finalName,
  });
  run("ffmpeg", args, { timeout: 600_000, cwd: workDir });
  const finalPath = path.join(workDir, finalName);
  if (!fs.existsSync(finalPath) || fs.statSync(finalPath).size < 50_000) {
    throw new Error("Vidéo finale vide ou invalide");
  }
  const duration = probeDuration(finalPath);
  const target = Number(spec.durationSeconds);
  const tolerance = Math.max(0.6, target * 0.03);
  if (Math.abs(duration - target) > tolerance) {
    throw new Error(`Contrôle final : durée rendue ${duration.toFixed(2)} s ≠ cible ${target.toFixed(2)} s`);
  }
  let thumbnailPath = null;
  if (result.thumbnail?.svg) {
    thumbnailPath = convertSvgToPng(result.thumbnail.svg, path.join(workDir, "thumbnail.png"), workDir);
  }
  log(`Vidéo finale : ${duration.toFixed(2)} s, ${(fs.statSync(finalPath).size / 1_048_576).toFixed(1)} Mo${thumbnailPath ? ", miniature PNG" : ""}`);
  return { finalPath, thumbnailPath, duration, targetDuration: target };
}
