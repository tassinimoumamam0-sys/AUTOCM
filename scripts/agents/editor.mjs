/**
 * Agent 7 — Montage Vidéo (Editor).
 * Génère : sous-titres ASS dynamiques lisibles, filtres Ken Burns (zoompan),
 * transitions xfade, et la commande FFmpeg finale calée sur la DURÉE EXACTE.
 * Fonctions pures (testables sans FFmpeg).
 */

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function formatAssTime(seconds) {
  const total = Math.max(0, Number(seconds) || 0);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = Math.floor(total % 60);
  const cs = Math.round((total - Math.floor(total)) * 100);
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${String(Math.min(99, cs)).padStart(2, "0")}`;
}

/** Découpe un texte en lignes de maxChars caractères (mots entiers). */
export function wrapSubtitleLines(text, maxChars = 32) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean);
  const lines = [];
  let current = "";
  for (const word of words) {
    if (!current) current = word;
    else if ((current + " " + word).length <= maxChars) current += ` ${word}`;
    else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

/**
 * Construit les cartes de sous-titres d'une scène : 1 à 2 lignes par carte,
 * durée proportionnelle au texte, sans chevauchement, dans les bornes de la scène.
 */
export function planSubtitleCues({ scenes = [], maxChars = 32, maxLines = 2, language = "fr", minDuration = 0.8 } = {}) {
  const cues = [];
  for (const scene of scenes) {
    const start = Number(scene.start) || 0;
    const end = Number(scene.end) || start + (Number(scene.duration) || 1);
    const duration = Math.max(0.1, end - start);
    const text = String(scene.narration || "").replace(/\s+/g, " ").trim();
    if (!text) continue;
    const lines = wrapSubtitleLines(text, maxChars);
    const maxCues = Math.max(1, Math.floor(duration / Math.max(0.6, minDuration)));
    let groups = [];
    for (let i = 0; i < lines.length; i += maxLines) groups.push(lines.slice(i, i + maxLines));
    if (groups.length > maxCues) {
      // Fusionne pour tenir dans la durée (lisibilité) en recoupant le texte en maxCues blocs.
      const totalChars = text.length;
      const perCue = Math.ceil(totalChars / maxCues);
      const regrouped = [];
      let buffer = "";
      for (const line of lines) {
        if (buffer && (buffer + " " + line).length > perCue * maxLines) {
          regrouped.push(buffer);
          buffer = line;
        } else {
          buffer = buffer ? `${buffer} ${line}` : line;
        }
      }
      if (buffer) regrouped.push(buffer);
      groups = regrouped.slice(0, maxCues).map((chunk) => wrapSubtitleLines(chunk, maxChars).slice(0, maxLines));
    }
    const totalChars = groups.reduce((sum, g) => sum + g.join(" ").length, 0) || 1;
    let cursor = start;
    groups.forEach((group, index) => {
      const chars = group.join(" ").length;
      const share = index === groups.length - 1 ? end - cursor : (duration * chars) / totalChars;
      const cueStart = cursor;
      const cueEnd = Math.min(end, cursor + share);
      cursor = cueEnd;
      cues.push({
        sceneIndex: scene.index,
        start: Number(cueStart.toFixed(2)),
        end: Number(cueEnd.toFixed(2)),
        lines: group,
        text: group.join("\\N"),
        chars,
        cps: cueEnd > cueStart ? Number((chars / (cueEnd - cueStart)).toFixed(2)) : 999,
        language,
      });
    });
  }
  return cues;
}

/** Feuille de style ASS + événements (sous-titres dynamiques incrustés). */
export function buildAssSubtitles({ scenes = [], width = 1080, height = 1920, language = "fr" } = {}) {
  const shortSide = Math.min(width, height);
  const fontSize = Math.max(24, Math.round(shortSide * 0.058));
  const maxChars = width < height ? 30 : 42;
  const cues = planSubtitleCues({ scenes, maxChars, maxLines: 2, language });
  const marginV = Math.round(height * 0.12);
  const outline = Math.max(3, Math.round(fontSize * 0.07));
  const header = `[Script Info]
ScriptType: v4.00+
PlayResX: ${width}
PlayResY: ${height}
WrapStyle: 2
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,DejaVu Sans,${fontSize},&H00FFFFFF,&H000000FF,&H001A0B05,&H99000000,-1,0,0,0,100,100,0,0,1,${outline},2,2,40,40,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;
  const events = cues
    .map(
      (cue) =>
        `Dialogue: 0,${formatAssTime(cue.start)},${formatAssTime(cue.end)},Default,,0,0,0,,{\\fad(120,120)}${cue.text}`,
    )
    .join("\n");
  return {
    ass: `${header}${events}\n`,
    cues,
    fontSize,
    maxCharsPerLine: maxChars,
    linesPerCue: 2,
    width,
    height,
  };
}

/** Contrôle de lisibilité des sous-titres (taille, caractères/ligne, vitesse de lecture). */
export function subtitleReadability(subtitle, { width = 1080, height = 1920 } = {}) {
  const issues = [];
  const shortSide = Math.min(width, height);
  const fontSize = subtitle?.fontSize || 0;
  if (fontSize < shortSide * 0.045) issues.push(`sous-titres : taille ${fontSize}px trop petite`);
  for (const cue of subtitle?.cues || []) {
    if ((cue.lines || []).length > (subtitle.linesPerCue || 2)) issues.push(`sous-titre à plus de 2 lignes (${cue.start}s)`);
    for (const line of cue.lines || []) {
      if (line.length > (subtitle.maxCharsPerLine || 38) + 2) {
        issues.push(`ligne de sous-titre trop longue (${line.length} caractères à ${cue.start}s)`);
      }
    }
    const duration = cue.end - cue.start;
    if (duration < 0.7) issues.push(`sous-titre trop court (${duration.toFixed(2)} s à ${cue.start}s)`);
    if (cue.cps > 17.5) issues.push(`sous-titre trop rapide (${cue.cps} car./s à ${cue.start}s)`);
  }
  return { ok: issues.length === 0, issues };
}

/** Filtre Ken Burns (zoom avant/arrière ou panoramique) pour une scène. */
export function kenBurnsFilter({ width = 1080, height = 1920, fps = 30, duration = 5, index = 0 } = {}) {
  const frames = Math.max(1, Math.round(duration * fps));
  const zoomMax = 1.16;
  const step = ((zoomMax - 1) / frames).toFixed(6);
  const w2 = Math.round(width * 2);
  const h2 = Math.round(height * 2);
  const mode = index % 3;
  let zoomExpr;
  let xExpr;
  let yExpr;
  if (mode === 0) {
    zoomExpr = `min(zoom+${step},${zoomMax})`;
    xExpr = "iw/2-(iw/zoom/2)";
    yExpr = "ih/2-(ih/zoom/2)";
  } else if (mode === 1) {
    zoomExpr = `max(${zoomMax}-${step}*on,1.0)`;
    xExpr = "iw/2-(iw/zoom/2)";
    yExpr = "ih/2-(ih/zoom/2)";
  } else {
    zoomExpr = `min(zoom+${step},${zoomMax})`;
    xExpr = `(iw-iw/zoom)*on/${frames}`;
    yExpr = "ih/2-(ih/zoom/2)";
  }
  return {
    filter: `scale=${w2}:${h2}:force_original_aspect_ratio=increase,crop=${w2}:${h2},zoompan=z='${zoomExpr}':x='${xExpr}':y='${yExpr}':d=1:s=${width}x${height}:fps=${fps},format=yuv420p`,
    frames,
    mode: ["zoom-in", "zoom-out", "pan-right"][mode],
  };
}

/**
 * Plan de montage complet : clips par scène, décalages xfade, concat audio, sous-titres.
 */
export function buildEditPlan({
  scenes = [],
  spec,
  transitionSeconds = 0.35,
  subtitleMaxChars,
} = {}) {
  const width = spec?.width || 1080;
  const height = spec?.height || 1920;
  const fps = spec?.fps || 30;
  const targetDuration = Number(spec?.durationSeconds) || scenes.reduce((s, sc) => s + (Number(sc.duration) || 0), 0);
  const n = scenes.length;
  const transition = n > 1 ? clamp(transitionSeconds, 0.1, 0.6) : 0;
  const clips = scenes.map((scene, index) => {
    const duration = Number(scene.duration) || 0;
    const extra = index === n - 1 ? transition * (n - 1) : 0;
    const renderDuration = Number((duration + extra).toFixed(3));
    const kb = kenBurnsFilter({ width, height, fps, duration: renderDuration, index });
    return {
      index,
      role: scene.role,
      start: Number(scene.start) || 0,
      duration,
      renderDuration,
      kenBurns: kb.filter,
      motion: kb.mode,
    };
  });
  const xfadeOffsets = [];
  let elapsed = 0;
  for (let i = 0; i < n - 1; i += 1) {
    elapsed += clips[i].duration;
    const offset = elapsed - transition * (i + 1);
    xfadeOffsets.push(Number(Math.max(0, offset).toFixed(3)));
  }
  const subtitle = buildAssSubtitles({
    scenes,
    width,
    height,
    language: spec?.language || "fr",
    ...(subtitleMaxChars ? { maxChars: subtitleMaxChars } : {}),
  });
  return {
    spec,
    width,
    height,
    fps,
    targetDuration,
    transitionSeconds: transition,
    clips,
    videoConcat: {
      method: n > 1 ? "xfade" : "none",
      xfadeOffsets,
      transition,
      totalDuration: targetDuration,
    },
    audioConcat: { method: "concat", channels: 2, sampleRate: 44100 },
    subtitle: { ...subtitle, readability: subtitleReadability(subtitle, { width, height }) },
    final: { duration: targetDuration, width, height, fps },
  };
}

/** Arguments FFmpeg d'un clip de scène (image fixe + audio). */
export function buildSceneClipArgs({
  imagePath,
  audioPath,
  duration,
  width = 1080,
  height = 1920,
  fps = 30,
  index = 0,
  outputPath,
} = {}) {
  const kb = kenBurnsFilter({ width, height, fps, duration, index });
  return [
    "-y",
    "-loop", "1",
    "-framerate", String(fps),
    "-t", Number(duration).toFixed(3),
    "-i", imagePath,
    "-i", audioPath,
    "-vf", kb.filter,
    "-t", Number(duration).toFixed(3),
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "22",
    "-pix_fmt", "yuv420p",
    "-r", String(fps),
    "-c:a", "aac",
    "-b:a", "160k",
    "-ar", "44100",
    "-ac", "2",
    "-shortest",
    outputPath,
  ];
}

/**
 * Commande FFmpeg finale : xfade des clips vidéo, concat des audios, incrustation des sous-titres,
 * calage strict sur la durée cible (-t).
 */
export function buildFinalFfmpegArgs({
  plan,
  clipFiles = [],
  audioFiles = [],
  subtitleFile = "subtitles.ass",
  outputPath = "final.mp4",
} = {}) {
  const n = plan.clips.length;
  if (n === 0) throw new Error("plan de montage sans scène");
  const args = ["-y"];
  for (const file of clipFiles) args.push("-i", file);
  for (const file of audioFiles) args.push("-i", file);
  const filters = [];
  if (n === 1) {
    filters.push("[0:v]null[vx]");
  } else {
    let previous = "[0:v]";
    for (let i = 1; i < n; i += 1) {
      const out = i === n - 1 ? "[vx]" : `[x${i}]`;
      filters.push(
        `${previous}[${i}:v]xfade=transition=fade:duration=${plan.transitionSeconds.toFixed(3)}:offset=${plan.videoConcat.xfadeOffsets[i - 1].toFixed(3)}${out}`,
      );
      previous = `[x${i}]`;
    }
  }
  if (audioFiles.length === n) {
    const inputs = audioFiles.map((_, i) => `[${n + i}:a]`).join("");
    filters.push(`${inputs}concat=n=${n}:v=0:a=1[ac]`);
  } else {
    filters.push(`anullsrc=r=44100:cl=stereo[ac]`);
  }
  const safeSub = String(subtitleFile).replace(/\\/g, "/").replace(/:/g, "\\:").replace(/'/g, "\\'");
  filters.push(`[vx]subtitles='${safeSub}':fontsdir=/usr/share/fonts[v]`);
  const fadeOut = Math.max(0, plan.targetDuration - 0.4);
  // Fondu de sortie audio (0,4 s) pour une fin propre.
  filters.push(`[ac]afade=t=out:st=${fadeOut.toFixed(3)}:d=0.4[aout]`);

  const target = Number(plan.targetDuration).toFixed(3);
  args.push(
    "-filter_complex", filters.join(";"),
    "-map", "[v]",
    "-map", "[aout]",
    "-t", target,
    "-c:v", "libx264",
    "-preset", "veryfast",
    "-crf", "22",
    "-pix_fmt", "yuv420p",
    "-r", String(plan.fps),
    "-c:a", "aac",
    "-b:a", "160k",
    "-ar", "44100",
    "-ac", "2",
    "-movflags", "+faststart",
    outputPath,
  );
  return args;
}
