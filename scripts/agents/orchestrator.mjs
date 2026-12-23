/**
 * Orchestrateur des 9 agents : enchaîne Veille → Scénariste → Directeur artistique → Miniature
 * → Posts images → Voix → Montage → SEO/Publisher → QA, avec boucle de rejet QA (max 2 révisions)
 * et mode dry-run sans publication réelle.
 */
import { pathToFileURL } from "node:url";
import { fetchTrends, pickTrend } from "./researcher.mjs";
import { generateVideoScriptAgent } from "./scriptwriter.mjs";
import { generateSceneVisuals } from "./visual.mjs";
import { generateThumbnail } from "./thumbnail.mjs";
import { generateImageCaption, generateImagePost } from "./imageposts.mjs";
import { planVoiceover } from "./voiceover.mjs";
import { buildEditPlan } from "./editor.mjs";
import { buildSeoMetadata, computeNextSlot, planPublish } from "./publisher.mjs";
import { runQa } from "./qa.mjs";

function brandHashtags(brand, platform = "youtube") {
  const stringToArray = (value) => String(value || "").split(/[,;\n]/).map((t) => t.trim()).filter(Boolean);
  return stringToArray(brand.topics)
    .slice(0, 3)
    .map((t) => t.replace(/[^\p{L}\p{N}]/gu, "").slice(0, 24))
    .filter(Boolean);
}

function compactVisuals(visuals) {
  return visuals.map((v) => ({
    index: v.index,
    source: v.source,
    mime: v.mime,
    prompt: v.prompt,
    environment: v.environment,
    hasImage: Boolean(v.dataUrl),
    bytes: v.dataUrl ? Math.round((v.dataUrl.length * 3) / 4) : 0,
  }));
}

/**
 * Pipeline vidéo complet (plan + QA + SEO). Le rendu FFmpeg/upload est fait par le worker.
 * @returns {Promise<object>} résultat avec `status`: 'pass' | 'revise' | 'blocked' | 'error' | 'dry_run'
 */
export async function runVideoPipeline({
  brand = {},
  platform = "youtube",
  durationSeconds = brand.video_duration || 60,
  aspect = brand.video_aspect || "",
  style = brand.image_style || "photorealiste",
  apiKey = "",
  imageApiKey = "",
  trend = null,
  trends = null,
  dryRun = false,
  fetchImpl = fetch,
  recentTexts = [],
  recentHashes = [],
  maxRevisions = 2,
  allowPaidImages = true,
  log = () => {},
} = {}) {
  const language = brand.language === "en" ? "en" : "fr";
  let trendList = Array.isArray(trends) ? trends : null;
  const warnings = [];
  if (!trend && (!trendList || trendList.length === 0)) {
    const topics = String(brand.topics || "")
      .split(/[,;\n]/)
      .map((t) => t.trim())
      .filter(Boolean);
    const research = await fetchTrends({
      topics: topics.length > 0 ? topics : [brand.activity || brand.brand_name].filter(Boolean),
      language,
      brand: brand.brand_name || "",
      activity: brand.activity || "",
      fetchImpl,
    });
    trendList = research.items;
    if (research.errors?.length) warnings.push(`veille : ${research.errors.slice(0, 2).join(" ; ")}`);
    if (research.fallback) warnings.push("veille : flux RSS indisponibles, sujets de marque utilisés");
  }
  const chosenTrend = trend || (trendList ? pickTrend(trendList, 0) : null);
  let fixes = [];
  let last = null;

  for (let attempt = 0; attempt <= maxRevisions; attempt += 1) {
    log(`Tentative ${attempt + 1}/${maxRevisions + 1} — génération du script`);
    const scriptResult = await generateVideoScriptAgent({
      apiKey,
      brand,
      trend: chosenTrend,
      durationSeconds,
      platform,
      aspect,
      fixes,
      fetchImpl,
      dryRun,
    });
    if (!scriptResult.ok) {
      return {
        status: "error",
        ok: false,
        stage: "scriptwriter",
        error: scriptResult.error,
        spec: scriptResult.spec,
        warnings,
        dryRun,
      };
    }
    const { script, spec } = scriptResult;
    warnings.push(...(scriptResult.warnings || []));
    log(`Scénario : ${script.scenes.length} scènes, ${spec.durationSeconds} s exactes — « ${script.title} »`);

    // Agent 3 — Directeur artistique (Nova + avatar).
    const visualResult = await generateSceneVisuals({
      scenes: script.scenes,
      style,
      aspect: spec.aspect,
      width: spec.width,
      height: spec.height,
      apiKey: imageApiKey || apiKey,
      referenceDataUrl: brand.avatar_data_url || "",
      provider: brand.image_provider || "",
      brand: brand.brand_name || "",
      fetchImpl,
      allowPaidImages,
    });
    const visuals = visualResult.visuals;
    if (visualResult.errors?.length) warnings.push(`images : ${visualResult.errors.slice(0, 2).join(" ; ")}`);

    // Agent 4 — Miniature (fond IA si disponible, sinon décor vectoriel Nova).
    const aiBackground = visuals.find((v) => v.source !== "local" && v.dataUrl)?.dataUrl || "";
    const thumbnail = generateThumbnail({
      title: script.title,
      thumbnailText: script.thumbnail_text,
      language,
      aspect: spec.aspect,
      backgroundDataUrl: aiBackground,
      variant: attempt,
    });

    // Agent 6 — Voix-off neuronale calée sur la durée.
    const voicePlan = planVoiceover({ scenes: script.scenes, language, voice: brand.voice || "" });

    // Agent 7 — Montage (Ken Burns, xfade, sous-titres ASS, durée exacte).
    const editPlan = buildEditPlan({ scenes: script.scenes, spec });

    // Agent 8 — SEO & planification.
    const seo = buildSeoMetadata({ script, spec, brand });
    const scheduleAt =
      brand.schedule_at ||
      computeNextSlot({
        now: new Date(),
        timezone: brand.timezone || "Europe/Paris",
        preferredTimes: brand.preferred_times || ["09:00", "18:00"],
        allowedDays: brand.allowed_days || [1, 2, 3, 4, 5, 6, 7],
      });
    const publishPlan = planPublish({
      platform,
      spec,
      dryRun,
      draft: brand.mode === "validation",
      metadata: seo,
      scheduleAt,
      notes: spec.notice ? [spec.notice] : [],
    });

    // Agent 9 — QA & conformité.
    const qa = runQa({
      kind: "video",
      script,
      spec,
      visuals,
      voicePlan,
      editPlan,
      subtitle: editPlan.subtitle,
      thumbnail,
      brand,
      recentTexts,
      recentHashes,
      dryRun,
    });
    last = { script, spec, visuals, thumbnail, voicePlan, editPlan, seo, publishPlan, qa, trend: chosenTrend };
    log(`QA : ${qa.verdict} (score ${qa.score})${qa.reasons.length ? ` — ${qa.reasons.slice(0, 2).join(" ; ")}` : ""}`);

    if (qa.verdict === "pass") {
      return {
        status: dryRun ? "dry_run" : "pass",
        ok: true,
        attempts: attempt + 1,
        dryRun,
        warnings: [...new Set(warnings)],
        ...last,
      };
    }
    if (qa.verdict === "block") {
      return {
        status: "blocked",
        ok: false,
        attempts: attempt + 1,
        dryRun,
        error: qa.reasons[0] || "bloqué par le contrôle qualité",
        warnings: [...new Set(warnings)],
        ...last,
      };
    }
    fixes = qa.fixes;
    log(`Révision demandée : ${fixes.slice(0, 2).join(" ; ")}`);
  }

  return {
    status: "blocked",
    ok: false,
    attempts: maxRevisions + 1,
    dryRun,
    error: `Contrôle qualité : ${last?.qa?.reasons?.[0] || "révisions épuisées"}`,
    warnings: [...new Set(warnings)],
    ...last,
  };
}

/**
 * Pipeline post images/carrousel : N images (1-10) + style, légende, QA.
 * @param {Record<string, any>} [opts]
 * @returns {Promise<{ status: string, ok: boolean, dryRun: boolean, carousel: { count: number, style: string, aspect: string, width: number, height: number, slides: { index: number, dataUrl: string, mime: string, source: string, prompt: string, environment: string }[] }, caption: string, hashtags: string[], content: string, qa: { verdict: "pass" | "revise" | "block", score: number, reasons: string[], warnings: string[] }, hash: string }>}
 */
export async function runImagePostPipeline(opts = {}) {
  const options = opts || {};
  const brand = options.brand || {};
  const {
    count = brand.image_count || 3,
    style = brand.image_style || "photorealiste",
    topic = "",
    platform = "youtube",
    aspect = "4:5",
    apiKey = "",
    referenceDataUrl = brand.avatar_data_url || "",
    provider = brand.image_provider || "",
    dryRun = false,
    fetchImpl = fetch,
    recentTexts = [],
    recentHashes = [],
    allowPaidImages = true,
  } = options;
  const language = brand.language === "en" ? "en" : "fr";
  const subject = topic || brand.topics || brand.activity || brand.brand_name || "";
  const carousel = await generateImagePost({
    count,
    style,
    topic: subject,
    brand: brand.brand_name || "",
    platform,
    aspect,
    apiKey,
    referenceDataUrl,
    provider,
    fetchImpl,
    allowPaidImages,
  });
  const captionResult = await generateImageCaption({
    apiKey,
    brand,
    topic: subject,
    style: carousel.style,
    count: carousel.count,
    language,
    fetchImpl,
  });
  const hashtags = captionResult.hashtags;
  const caption = `${captionResult.caption}${hashtags.length ? `\n\n${hashtags.map((h) => `#${h}`).join(" ")}` : ""}`;
  const qa = runQa({
    kind: "image_post",
    carousel,
    caption,
    hashtags,
    script: { title: (subject || brand.brand_name || "Post").slice(0, 100), description: caption, scenes: [] },
    brand,
    recentTexts,
    recentHashes,
    dryRun,
  });
  const hash = qa.hash;
  return {
    status: qa.verdict === "pass" ? (dryRun ? "dry_run" : "pass") : qa.verdict === "block" ? "blocked" : "blocked",
    ok: qa.verdict === "pass",
    dryRun,
    carousel,
    caption: captionResult.caption,
    hashtags,
    content: caption,
    qa,
    hash,
  };
}

/** Représentation compacte (sans data URLs) pour les logs et le dry-run. */
export function summarizeVideoResult(result) {
  if (!result) return null;
  const { visuals, thumbnail, script, spec, voicePlan, editPlan, seo, qa, publishPlan } = result;
  return {
    status: result.status,
    ok: result.ok,
    dryRun: result.dryRun,
    attempts: result.attempts,
    warnings: result.warnings,
    error: result.error,
    spec: spec
      ? { platform: spec.platform, aspect: spec.aspect, width: spec.width, height: spec.height, durationSeconds: spec.durationSeconds }
      : null,
    script: script
      ? {
          title: script.title,
          topic: script.topic,
          scenes: script.scenes.map((s) => ({ role: s.role, start: s.start, end: s.end, duration: s.duration, words: s.narration.split(/\s+/).filter(Boolean).length })),
          thumbnail_text: script.thumbnail_text,
        }
      : null,
    visuals: visuals ? compactVisuals(visuals) : [],
    thumbnail: thumbnail ? { text: thumbnail.text, ok: thumbnail.ok, contrast: thumbnail.contrast } : null,
    voice: voicePlan ? { engine: voicePlan.engine, voice: voicePlan.voice, totalExpected: voicePlan.totalExpected, scenes: voicePlan.scenes.map((s) => ({ index: s.index, rate: s.rate, expectedDuration: s.expectedDuration })) } : null,
    editing: editPlan
      ? {
          targetDuration: editPlan.targetDuration,
          transitionSeconds: editPlan.transitionSeconds,
          xfadeOffsets: editPlan.videoConcat.xfadeOffsets,
          clips: editPlan.clips.map((c) => ({ index: c.index, renderDuration: c.renderDuration, motion: c.motion })),
          subtitles: { fontSize: editPlan.subtitle.fontSize, cues: editPlan.subtitle.cues.length, readability: editPlan.subtitle.readability },
        }
      : null,
    seo,
    publishPlan,
    qa: qa ? { verdict: qa.verdict, score: qa.score, reasons: qa.reasons, warnings: qa.warnings, checks: qa.checks.map((c) => ({ id: c.id, ok: c.ok, severity: c.severity, detail: c.detail })) } : null,
  };
}

/* ---------- Démonstration CLI (dry-run sans réseau) ---------- */

async function demo() {
  const brand = {
    brand_name: "AutoCM Demo",
    activity: "conseils pratiques pour créateurs",
    description: "Marque de démonstration pour le mode simulation.",
    audience: "créateurs de contenu",
    tone: "amical",
    language: "fr",
    topics: "astuces vidéo, organisation",
    banned_words: "",
    goal: "notoriete",
    mode: "validation",
    image_style: "illustration",
  };
  const result = await runVideoPipeline({
    brand,
    platform: "youtube",
    durationSeconds: 30,
    aspect: "9:16",
    dryRun: true,
    apiKey: "",
    allowPaidImages: false,
    log: (line) => console.error(`[demo] ${line}`),
  });
  console.log(JSON.stringify(summarizeVideoResult(result), null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  demo().catch((error) => {
    console.error(error);
    process.exit(1);
  });
}
