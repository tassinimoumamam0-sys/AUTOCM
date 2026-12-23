/**
 * Agent 3 — Directeur Artistique (Visual Generator).
 * Remplace Pixabay : génération IA cohérente avec le Character Sheet fixe de Nova (bleu),
 * format adapté au support. Chaîne de repli : Gemini image → Pollinations (option) → PNG Nova local.
 */
import { geminiImage } from "./gemini.mjs";
import { STYLE_PROMPTS, normalizeStyle } from "./platform-rules.mjs";
import { NOVA_CHARACTER_SHEET, environmentFor, novaScenePrompt, renderNovaPng } from "./nova.mjs";

export function imageProvider() {
  const value = String(process.env.IMAGE_PROVIDER || "").trim().toLowerCase();
  return ["gemini", "pollinations", "local"].includes(value) ? value : "";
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

/** Image gratuite sans clé (option IMAGE_PROVIDER=pollinations) — quota non garanti. */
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

/**
 * Génère une image par scène. Ne lève jamais : chaque scène reçoit toujours un visuel
 * (IA si disponible, sinon PNG Nova local gratuit et publiable).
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
  const chosen = provider || imageProvider() || (apiKey && allowPaidImages ? "gemini" : "local");
  const errors = [];
  const visuals = [];
  for (const item of prompts) {
    let result = { dataUrl: "", mime: "", source: "local", error: "" };
    if (chosen !== "local" && (chosen === "pollinations" || (apiKey && allowPaidImages))) {
      // 1) Gemini image (payant, seulement si une clé est fournie et le fournisseur l'autorise).
      if (apiKey && allowPaidImages && chosen !== "pollinations") {
        const generated = await geminiImage({
          apiKey,
          system: `Tu es directeur artistique. Personnage fixe : ${NOVA_CHARACTER_SHEET}`,
          prompt: item.prompt,
          reference: referenceDataUrl || null,
          aspectRatio: aspect,
          models: imageModel ? [imageModel] : [],
          fetchImpl,
        });
        if (generated.dataUrl) {
          result = { dataUrl: generated.dataUrl, mime: generated.mime || "image/png", source: "gemini", error: "" };
        } else if (generated.error) {
          errors.push(`scène ${item.index + 1} : ${generated.error}`);
          if (generated.error.includes("quota")) {
            // Quota images atteint : pas besoin de réessayer sur les scènes suivantes.
            break;
          }
        }
      }
      // 2) Pollinations gratuit (option explicite).
      if (!result.dataUrl && chosen === "pollinations") {
        const poll = await fetchPollinationsImage({ prompt: item.prompt, width, height, fetchImpl });
        if (poll.dataUrl) result = { dataUrl: poll.dataUrl, mime: poll.mime || "image/jpeg", source: "pollinations", error: "" };
        else if (poll.error) errors.push(`scène ${item.index + 1} : ${poll.error}`);
      }
    }
    visuals.push({ ...item, ...result });
  }
  // Complète les scènes restantes avec le PNG Nova local (toujours disponible).
  for (let i = 0; i < prompts.length; i += 1) {
    if (visuals[i]) continue;
    const item = prompts[i];
    visuals.push({ ...item, dataUrl: "", mime: "", source: "local", error: "" });
  }
  for (const visual of visuals) {
    if (!visual.dataUrl) {
      const png = renderNovaPng({
        width,
        height,
        variant: visual.index,
        environment: visual.environment,
        caption: "",
      });
      visual.dataUrl = png.dataUrl;
      visual.mime = png.mime;
      visual.source = "local";
    }
  }
  visuals.sort((a, b) => a.index - b.index);
  return { visuals, provider: chosen, errors };
}

export function visualSummary(visuals = []) {
  const counts = { gemini: 0, pollinations: 0, local: 0 };
  for (const visual of visuals) {
    if (visual.source in counts) counts[visual.source] += 1;
  }
  return counts;
}
