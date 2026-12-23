/**
 * Agent 3 — Directeur Artistique (Visual Generator).
 * Remplace Pixabay : génération IA cohérente avec le Character Sheet fixe de Nova (bleu),
 * format adapté au support.
 *
 * 100 % cloud : Pollinations (gratuit, sans clé) est le fournisseur par défaut.
 * Replis cloud : Hugging Face (HF_TOKEN gratuit) puis Gemini image (payant, optionnel).
 * Le rendu PNG local de Nova ne sert que si IMAGE_PROVIDER=local est demandé explicitement ;
 * il s'exécute dans la mémoire du runner GitHub Actions, jamais sur l'ordinateur de l'utilisateur.
 */
import { geminiImage } from "./gemini.mjs";
import { STYLE_PROMPTS, normalizeStyle } from "./platform-rules.mjs";
import { NOVA_CHARACTER_SHEET, environmentFor, novaScenePrompt, renderNovaPng } from "./nova.mjs";

export const HF_IMAGE_MODEL = "black-forest-labs/FLUX.1-schnell";

export function imageProvider() {
  const value = String(process.env.IMAGE_PROVIDER || "").trim().toLowerCase();
  return ["gemini", "pollinations", "huggingface", "local"].includes(value) ? value : "";
}

export function planVisualPrompts({ scenes = [], style = "photorealiste", aspect = "9:16", brand = "" } = {}) {
  const cleanStyle = normalizeStyle(style);
  const stylePrompt = STYLE_PROMPTS[cleanStyle];
  return scenes.map((scene, index) => {
    const environment = scene.environment || environmentFor(index);
    const prompt =
      scene.visual_prompt && scene.visual_prompt.includes("Nova")
        ? scene.visual_prompt
        : novaScenePrompt({
            environment,
            action: scene.role === "hook" ? "regarde la caméra avec assurance" : scene.on_screen_text || "",
            stylePrompt,
            aspect,
            extra: brand ? `marque : ${brand}.` : "",
          });
    return { index, prompt, environment, style: cleanStyle, aspect };
  });
}

/** Image gratuite sans clé (Pollinations) — quota non garanti, aucune installation. */
export async function fetchPollinationsImage({
  prompt,
  width = 1080,
  height = 1920,
  fetchImpl = fetch,
  timeoutMs = 90_000,
} = {}) {
  try {
    const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&model=flux&nologo=true&seed=${Math.floor(Math.random() * 1_000_000)}`;
    const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return { dataUrl: "", mime: "", error: `Pollinations HTTP ${response.status}` };
    const mime = (response.headers?.get?.("content-type") || "image/jpeg").split(";")[0];
    if (!mime.startsWith("image/")) return { dataUrl: "", mime: "", error: "Pollinations : réponse non image" };
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 5_000) return { dataUrl: "", mime: "", error: "Pollinations : image vide" };
    return { dataUrl: `data:${mime};base64,${buffer.toString("base64")}`, mime, error: "" };
  } catch (error) {
    return { dataUrl: "", mime: "", error: error instanceof Error ? error.message : "Pollinations erreur réseau" };
  }
}

/** Image cloud gratuite avec un jeton Hugging Face (HF_TOKEN, palier gratuit). */
export async function fetchHuggingFaceImage({
  prompt,
  token = "",
  fetchImpl = fetch,
  timeoutMs = 120_000,
  model = HF_IMAGE_MODEL,
} = {}) {
  if (!token) return { dataUrl: "", mime: "", error: "Hugging Face : HF_TOKEN absent" };
  try {
    const response = await fetchImpl(`https://api-inference.huggingface.co/models/${model}`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        Accept: "image/png",
      },
      body: JSON.stringify({ inputs: prompt, parameters: { width: 1024, height: 1024 } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!response.ok) {
      const detail = (await response.text().catch(() => "")).slice(0, 200);
      return { dataUrl: "", mime: "", error: `Hugging Face HTTP ${response.status}${detail ? ` : ${detail}` : ""}` };
    }
    const mime = (response.headers?.get?.("content-type") || "image/png").split(";")[0];
    if (!mime.startsWith("image/")) return { dataUrl: "", mime: "", error: "Hugging Face : réponse non image" };
    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length < 5_000) return { dataUrl: "", mime: "", error: "Hugging Face : image vide" };
    return { dataUrl: `data:${mime};base64,${buffer.toString("base64")}`, mime, error: "" };
  } catch (error) {
    return { dataUrl: "", mime: "", error: error instanceof Error ? error.message : "Hugging Face erreur réseau" };
  }
}

async function cloudImage({ prompt, width, height, apiKey, imageModel, referenceDataUrl, fetchImpl, allowPaidImages, order }) {
  let lastError = "";
  for (const provider of order) {
    if (provider === "gemini") {
      if (!apiKey || !allowPaidImages) continue;
      const generated = await geminiImage({
        apiKey,
        system: `Tu es directeur artistique. Personnage fixe : ${NOVA_CHARACTER_SHEET}`,
        prompt,
        reference: referenceDataUrl || null,
        aspectRatio: "9:16",
        models: imageModel ? [imageModel] : [],
        fetchImpl,
      });
      if (generated.dataUrl) {
        return { dataUrl: generated.dataUrl, mime: generated.mime || "image/png", source: "gemini", error: "" };
      }
      if (generated.error) lastError = generated.error;
    }
    if (provider === "pollinations") {
      const poll = await fetchPollinationsImage({ prompt, width, height, fetchImpl });
      if (poll.dataUrl) return { dataUrl: poll.dataUrl, mime: poll.mime || "image/jpeg", source: "pollinations", error: "" };
      if (poll.error) lastError = poll.error;
    }
    if (provider === "huggingface") {
      const hf = await fetchHuggingFaceImage({ prompt, token: process.env.HF_TOKEN || "", fetchImpl });
      if (hf.dataUrl) return { dataUrl: hf.dataUrl, mime: hf.mime || "image/png", source: "huggingface", error: "" };
      if (hf.error) lastError = hf.error;
    }
  }
  return { dataUrl: "", mime: "", source: "", error: lastError || "aucun fournisseur cloud disponible" };
}

/**
 * Génère une image par scène, uniquement via des services cloud.
 * Ne lève jamais : les scènes sans image restent vides et l'Agent QA bloque la vidéo
 * avec un message clair (aucun visuel n'est fabriqué sur l'ordinateur de l'utilisateur).
 */
export async function generateSceneVisuals({
  scenes = [],
  style = "photorealiste",
  aspect = "9:16",
  width = 1080,
  height = 1920,
  apiKey = "",
  imageModel = "",
  referenceDataUrl = "",
  provider = "",
  brand = "",
  fetchImpl = fetch,
  allowPaidImages = true,
} = {}) {
  const prompts = planVisualPrompts({ scenes, style, aspect, brand });
  // Défaut 100 % gratuit et cloud : Pollinations. Gemini image seulement sur demande explicite.
  const chosen = provider || imageProvider() || "pollinations";
  const cloudOrder =
    chosen === "gemini"
      ? ["gemini", "pollinations", "huggingface"]
      : chosen === "huggingface"
        ? ["huggingface", "pollinations"]
        : ["pollinations", "huggingface"];
  const errors = [];
  const visuals = [];
  for (const item of prompts) {
    if (chosen === "local") {
      const png = renderNovaPng({ width, height, variant: item.index, environment: item.environment, caption: "" });
      visuals.push({ ...item, dataUrl: png.dataUrl, mime: png.mime, source: "local", error: "" });
      continue;
    }
    const result = await cloudImage({
      prompt: item.prompt,
      width,
      height,
      apiKey,
      imageModel,
      referenceDataUrl,
      fetchImpl,
      allowPaidImages,
      order: cloudOrder,
    });
    if (!result.dataUrl && result.error) errors.push(`scène ${item.index + 1} : ${result.error}`);
    visuals.push({ ...item, ...result });
  }
  visuals.sort((a, b) => a.index - b.index);
  return { visuals, provider: chosen, errors };
}

export function visualSummary(visuals = []) {
  const counts = { gemini: 0, pollinations: 0, huggingface: 0, local: 0 };
  for (const visual of visuals) {
    if (visual.source in counts) counts[visual.source] += 1;
  }
  return counts;
}
