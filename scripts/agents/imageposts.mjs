/**
 * Agent 5 — Posts Images (Image Post Creator).
 * L'utilisateur fixe le NOMBRE D'IMAGES (1 à 10) et le STYLE.
 * Cohérence Nova (Character Sheet + avatar).
 * 100 % cloud : Pollinations (gratuit sans clé) puis Hugging Face (HF_TOKEN).
 * Le PNG Nova local n'est utilisé que si IMAGE_PROVIDER=local est demandé explicitement.
 */
import { geminiImage, geminiText, parseJsonLoose } from "./gemini.mjs";
import { STYLE_PROMPTS, normalizeImageCount, normalizeStyle } from "./platform-rules.mjs";
import { environmentFor, novaScenePrompt, renderNovaPng } from "./nova.mjs";
import { fetchHuggingFaceImage, fetchPollinationsImage, imageProvider } from "./visual.mjs";

const ANGLES = [
  "regarde la caméra avec un sourire confiant",
  "montre le sujet principal d'un geste de la main",
  "réfléchit, main au menton",
  "pointe vers le haut avec énergie",
  "travaille sur un ordinateur portable",
  "marche vers l'avant, dynamique",
  "compare deux choix, curieux",
  "célèbre une réussite, poings levés",
  "explique calmement, face à la caméra",
  "invite à passer à l'action, regard complice",
];

export function dimensionsForAspect(aspect = "4:5") {
  if (aspect === "9:16") return { width: 1080, height: 1920 };
  if (aspect === "1:1") return { width: 1080, height: 1080 };
  if (aspect === "16:9") return { width: 1920, height: 1080 };
  return { width: 1080, height: 1350 };
}

export function planCarousel({
  count = 3,
  style = "photorealiste",
  topic = "",
  brand = "",
  aspect = "4:5",
  platform = "youtube",
} = {}) {
  const n = normalizeImageCount(count, platform);
  const cleanStyle = normalizeStyle(style);
  const stylePrompt = STYLE_PROMPTS[cleanStyle];
  const slides = [];
  for (let i = 0; i < n; i += 1) {
    const role = n === 1 ? "cover" : i === 0 ? "cover" : i === n - 1 ? "cta" : "point";
    const environment = environmentFor(i + 1);
    const action =
      role === "cover"
        ? "regarde la caméra avec assurance"
        : role === "cta"
          ? "pointe vers la caméra, invitant à passer à l'action"
          : ANGLES[(i + 1) % ANGLES.length];
    const prompt = novaScenePrompt({
      environment,
      action,
      stylePrompt,
      aspect,
      extra: topic ? `Sujet : ${String(topic).slice(0, 120)}.` : brand ? `Marque : ${brand}.` : "",
    });
    slides.push({
      index: i,
      role,
      environment,
      action,
      prompt,
      caption: role === "cover" ? "Accroche" : role === "cta" ? "Appel à l'action" : `Point ${i}`,
    });
  }
  return { count: n, style: cleanStyle, aspect, slides };
}

/**
 * Génère les N visuels du carrousel. Ne lève jamais : repli PNG Nova local pour chaque slide.
 */
export async function generateImagePost({
  count = 3,
  style = "photorealiste",
  topic = "",
  brand = "",
  platform = "youtube",
  aspect = "4:5",
  apiKey = "",
  referenceDataUrl = "",
  provider = "",
  fetchImpl = fetch,
  allowPaidImages = true,
} = {}) {
  const plan = planCarousel({ count, style, topic, brand, aspect, platform });
  const { width, height } = dimensionsForAspect(aspect);
  const chosen = provider || imageProvider() || "pollinations";
  const order =
    chosen === "gemini"
      ? ["gemini", "pollinations", "huggingface"]
      : chosen === "huggingface"
        ? ["huggingface", "pollinations"]
        : ["pollinations", "huggingface"];
  const errors = [];
  const slides = [];
  for (const slide of plan.slides) {
    let dataUrl = "";
    let mime = "";
    let source = "";
    if (chosen === "local") {
      const png = renderNovaPng({ width, height, variant: slide.index, environment: slide.environment, caption: "" });
      slides.push({ ...slide, dataUrl: png.dataUrl, mime: png.mime, source: "local", width, height });
      continue;
    }
    for (const providerName of order) {
      if (dataUrl) break;
      if (providerName === "gemini" && apiKey && allowPaidImages) {
        const generated = await geminiImage({
          apiKey,
          prompt: slide.prompt,
          reference: referenceDataUrl || null,
          aspectRatio: aspect,
          fetchImpl,
        });
        if (generated.dataUrl) {
          dataUrl = generated.dataUrl;
          mime = generated.mime || "image/png";
          source = "gemini";
        } else if (generated.error) {
          errors.push(`image ${slide.index + 1} : ${generated.error}`);
        }
      }
      if (providerName === "pollinations" && !dataUrl) {
        const poll = await fetchPollinationsImage({ prompt: slide.prompt, width, height, fetchImpl });
        if (poll.dataUrl) {
          dataUrl = poll.dataUrl;
          mime = poll.mime || "image/jpeg";
          source = "pollinations";
        } else if (poll.error) errors.push(`image ${slide.index + 1} : ${poll.error}`);
      }
      if (providerName === "huggingface" && !dataUrl) {
        const hf = await fetchHuggingFaceImage({ prompt: slide.prompt, token: process.env.HF_TOKEN || "", fetchImpl });
        if (hf.dataUrl) {
          dataUrl = hf.dataUrl;
          mime = hf.mime || "image/png";
          source = "huggingface";
        } else if (hf.error) errors.push(`image ${slide.index + 1} : ${hf.error}`);
      }
    }
    slides.push({ ...slide, dataUrl, mime, source, width, height });
  }
  return { count: plan.count, style: plan.style, aspect, width, height, slides, errors, provider: chosen };
}

/** Légende + hashtags du post images (Gemini si clé, sinon gabarit). */
export async function generateImageCaption({
  apiKey = "",
  brand = {},
  topic = "",
  style = "photorealiste",
  count = 1,
  language = "fr",
  fetchImpl = fetch,
} = {}) {
  const lang = language === "en" ? "en" : "fr";
  const brandName = brand.brand_name || brand.name || "AutoCM";
  const profile = { hashtagsMax: 3 };
  const fallback = () => ({
    caption:
      lang === "en"
        ? `${topic || brand.activity || brandName} — ${count} image${count > 1 ? "s" : ""} to discover.`
        : `${topic || brand.activity || brandName} — ${count} image${count > 1 ? "s" : ""} à découvrir.`,
    hashtags: [brandName, brand.activity, topic]
      .map((t) => String(t || "").trim().replace(/[^\p{L}\p{N}]/gu, ""))
      .filter(Boolean)
      .slice(0, profile.hashtagsMax),
  });
  if (!apiKey) return fallback();
  const system = `You write short social media carousel captions for "${brandName}" (${brand.activity || ""}).
Language: ${lang === "en" ? "English" : "French"}. Tone: ${brand.tone || "professionnel"}.
Never invent facts, prices, dates or statistics. Reply ONLY with JSON: {"caption": "1-2 sentences", "hashtags": ["2 or 3 tags without #"]}.`;
  const result = await geminiText({
    apiKey,
    system,
    prompt: `Carousel of ${count} image(s), style ${style}, subject: "${topic || brand.activity || brandName}".`,
    maxTokens: 500,
    json: true,
    fetchImpl,
  });
  const parsed = result.ok ? parseJsonLoose(result.text) : null;
  if (!parsed) return fallback();
  const caption = String(parsed.caption || "").trim().slice(0, 1800) || fallback().caption;
  const tags = (Array.isArray(parsed.hashtags) ? parsed.hashtags : [])
    .map((t) => String(t || "").replace(/^#/, "").replace(/[^\p{L}\p{N}_]/gu, "").trim())
    .filter(Boolean)
    .slice(0, profile.hashtagsMax);
  return { caption, hashtags: tags.length > 0 ? tags : fallback().hashtags };
}

export function validateCarousel(carousel) {
  const issues = [];
  if (!carousel || !Array.isArray(carousel.slides)) return { ok: false, issues: ["carrousel vide"] };
  if (carousel.count < 1 || carousel.count > 10) issues.push("nombre d'images hors 1-10");
  if (carousel.slides.length !== carousel.count) {
    issues.push(`${carousel.slides.length} image(s) générée(s) pour ${carousel.count} demandée(s)`);
  }
  for (const slide of carousel.slides) {
    if (!slide.dataUrl || !slide.dataUrl.startsWith("data:image/")) {
      issues.push(`image ${slide.index + 1} absente`);
    }
  }
  return { ok: issues.length === 0, issues };
}
