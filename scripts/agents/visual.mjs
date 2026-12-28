/**
 * Agent 3 — Directeur Artistique (Visual Generator).
 * 100 % cloud : Pollinations (gratuit, sans clé) puis Hugging Face (HF_TOKEN gratuit).
 * Aucun rendu local : le PNG Nova local n'est plus utilisé.
 */
import { STYLE_PROMPTS, normalizeStyle } from "./platform-rules.mjs";
import { NOVA_CHARACTER_SHEET, environmentFor, novaScenePrompt } from "./nova.mjs";

export const HF_IMAGE_MODEL = "black-forest-labs/FLUX.1-schnell";

export function imageProvider() {
  const value = String(process.env.IMAGE_PROVIDER || "").trim().toLowerCase();
  return value === "huggingface" ? "huggingface" : "pollinations";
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

const _imageCache = new Map();

/** Image gratuite sans clé (Pollinations) — quota non garanti, aucun installation. */
export async function fetchPollinationsImage({
  prompt,
  width = 1080,
  height = 1920,
  fetchImpl = fetch,
  timeoutMs = 90_000,
  retries = 3,
  retryDelayMs = Number(process.env.VISUAL_RETRY_DELAY_MS ?? 2000),
  sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve()),
} = {}) {
  const key = `poll:${prompt}:${width}x${height}`;
  if (_imageCache.has(key)) return _imageCache.get(key);
  let lastError = "";
  for (let attempt = 1; attempt <= retries; attempt += 1) {
    try {
      const url = `https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?width=${width}&height=${height}&model=flux&nologo=true&seed=${Math.floor(Math.random() * 1_000_000)}`;
      const response = await fetchImpl(url, { signal: AbortSignal.timeout(timeoutMs) });
      if (!response.ok) {
        lastError = `Pollinations HTTP ${response.status}`;
      } else {
        const mime = (response.headers?.get?.("content-type") || "image/jpeg").split(";")[0];
        if (!mime.startsWith("image/")) {
          lastError = "Pollinations : réponse non image";
        } else {
          const buffer = Buffer.from(await response.arrayBuffer());
          if (buffer.length < 5_000) {
            lastError = "Pollinations : image vide";
          } else {
            const result = { dataUrl: `data:${mime};base64,${buffer.toString("base64")}`, mime, error: "" };
            _imageCache.set(key, result);
            return result;
          }
        }
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Pollinations erreur réseau";
    }
    if (attempt < retries) await sleep(retryDelayMs * attempt);
  }
  const result = { dataUrl: "", mime: "", error: lastError || "Pollinations indisponible" };
  return result;
}

/** Image cloud gratuite avec un jeton Hugging Face (HF_TOKEN, palier gratuit). */
export async function fetchHuggingFaceImage({
  prompt,
  token = process.env.HF_TOKEN || "",
  fetchImpl = fetch,
  timeoutMs = 120_000,
  model = HF_IMAGE_MODEL,
  width = 1024,
  height = 1024,
  retries = 2,
  retryDelayMs = Number(process.env.VISUAL_RETRY_DELAY_MS ?? 2000),
  sleep = (ms) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve()),
} = {}) {
  if (!token) return { dataUrl: "", mime: "", error: "Hugging Face : HF_TOKEN absent" };
  const key = `hf:${prompt}:${model}:${width}x${height}`;
  if (_imageCache.has(key)) return _imageCache.get(key);
  let lastError = "";
  for (let attempt = 1; attempt <= retries; attempt += 1) {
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
        lastError = `Hugging Face HTTP ${response.status}${detail ? ` : ${detail}` : ""}`;
      } else {
        const mime = (response.headers?.get?.("content-type") || "image/png").split(";")[0];
        if (!mime.startsWith("image/")) {
          lastError = "Hugging Face : réponse non image";
        } else {
          const buffer = Buffer.from(await response.arrayBuffer());
          if (buffer.length < 5_000) {
            lastError = "Hugging Face : image vide";
          } else {
            const result = { dataUrl: `data:${mime};base64,${buffer.toString("base64")}`, mime, error: "" };
            _imageCache.set(key, result);
            return result;
          }
        }
      }
    } catch (error) {
      lastError = error instanceof Error ? error.message : "Hugging Face erreur réseau";
    }
    if (attempt < retries) await sleep(retryDelayMs * attempt);
  }
  return { dataUrl: "", mime: "", error: lastError || "Hugging Face indisponible" };
}

async function cloudImage({ prompt, width, height, fetchImpl, order }) {
  let lastError = "";
  for (const provider of order) {
    if (provider === "pollinations") {
      const poll = await fetchPollinationsImage({ prompt, width, height, fetchImpl });
      if (poll.dataUrl) return { dataUrl: poll.dataUrl, mime: poll.mime || "image/jpeg", source: "pollinations", error: "" };
      if (poll.error) lastError = poll.error;
    }
    if (provider === "huggingface") {
      const hf = await fetchHuggingFaceImage({ prompt, fetchImpl });
      if (hf.dataUrl) return { dataUrl: hf.dataUrl, mime: hf.mime || "image/png", source: "huggingface", error: "" };
      if (hf.error) lastError = hf.error;
    }
  }
  return { dataUrl: "", mime: "", source: "", error: lastError || "aucun fournisseur cloud disponible" };
}

export async function generateSceneVisuals({
  scenes = [],
  style = "photorealiste",
  aspect = "9:16",
  width = 1080,
  height = 1920,
  provider = "",
  brand = "",
  fetchImpl = fetch,
} = {}) {
  const prompts = planVisualPrompts({ scenes, style, aspect, brand });
  const chosen = provider === "huggingface" ? "huggingface" : "pollinations";
  const cloudOrder = chosen === "huggingface" ? ["huggingface", "pollinations"] : ["pollinations", "huggingface"];
  const errors = [];
  const visuals = [];
  for (const item of prompts) {
    const result = await cloudImage({ prompt: item.prompt, width, height, fetchImpl, order: cloudOrder });
    if (!result.dataUrl && result.error) errors.push(`scène ${item.index + 1} : ${result.error}`);
    visuals.push({ ...item, ...result });
  }
  visuals.sort((a, b) => a.index - b.index);
  return { visuals, provider: chosen, errors };
}

export function visualSummary(visuals = []) {
  const counts = { pollinations: 0, huggingface: 0 };
  for (const visual of visuals) {
    if (visual.source in counts) counts[visual.source] += 1;
  }
  return counts;
}

export function clearImageCache() {
  _imageCache.clear();
}
