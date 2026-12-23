/**
 * Client Gemini minimal (texte + image) avec repli de modèles et délais.
 * Aucune dépendance npm : fetch natif (injectable pour les tests).
 */
export const DEFAULT_TEXT_MODEL = "gemini-3.5-flash-lite";
export const FALLBACK_TEXT_MODELS = ["gemini-flash-lite-latest", "gemini-3.5-flash"];
export const DEFAULT_IMAGE_MODELS = ["gemini-2.5-flash-image", "gemini-3.1-flash-image"];

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/** Extrait un objet JSON d'une réponse texte (tolère les blocs ```json). */
export function parseJsonLoose(text) {
  if (typeof text !== "string" || !text.trim()) return null;
  const cleaned = text
    .trim()
    .replace(/^```(?:json)?/i, "")
    .replace(/```$/i, "")
    .trim();
  const candidates = [cleaned];
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1));
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const value = JSON.parse(candidate);
      if (value && typeof value === "object" && !Array.isArray(value)) return value;
    } catch {
      // Essai suivant.
    }
  }
  return null;
}

function uniqueModels(list) {
  return list.filter((model, i, all) => typeof model === "string" && model && all.indexOf(model) === i);
}

function textFromResponse(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .map((part) => (typeof part?.text === "string" ? part.text : ""))
    .join("")
    .trim();
}

/**
 * Génère du texte avec Gemini.
 * @returns {Promise<{ok: boolean, text: string, error: string, model: string}>}
 */
export async function geminiText({
  apiKey = "",
  system = "",
  prompt = "",
  maxTokens = 2048,
  json = false,
  model = "",
  fallbacks = FALLBACK_TEXT_MODELS,
  temperature,
  fetchImpl = fetch,
  timeoutMs = 45_000,
} = {}) {
  const key = String(apiKey || "").trim();
  if (!key) return { ok: false, text: "", error: "clé Gemini manquante", model: "" };
  const models = uniqueModels([model || process.env.GEMINI_MODEL || DEFAULT_TEXT_MODEL, ...(fallbacks || [])]);
  let lastError = "";
  for (const candidate of models) {
    try {
      const body = {
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: typeof temperature === "number" ? temperature : json ? 0.75 : 0.8,
          maxOutputTokens: maxTokens,
          ...(json ? { responseMimeType: "application/json" } : {}),
        },
      };
      if (system) body.system_instruction = { parts: [{ text: system }] };
      const response = await fetchImpl(`${BASE}/${encodeURIComponent(candidate)}:generateContent`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        lastError = `Gemini HTTP ${response.status}${detail ? ` : ${detail.slice(0, 240)}` : ""}`;
        // Modèle retiré/inconnu : essayer le suivant. 429/403 : inutile d'insister sur un autre modèle texte.
        if (response.status === 404 || response.status === 400) continue;
        if (response.status === 429) {
          return { ok: false, text: "", error: "quota Gemini atteint (réessayez plus tard)", model: candidate };
        }
        return { ok: false, text: "", error: lastError, model: candidate };
      }
      const data = await response.json().catch(() => ({}));
      const text = textFromResponse(data);
      if (!text) {
        lastError = "réponse Gemini vide";
        continue;
      }
      return { ok: true, text, error: "", model: candidate };
    } catch (error) {
      lastError = error instanceof Error ? error.message : "erreur réseau Gemini";
    }
  }
  return { ok: false, text: "", error: lastError || "échec Gemini", model: models[0] || "" };
}

function parseDataUrl(dataUrl) {
  const match = /^data:([^;]+);base64,(.+)$/s.exec(String(dataUrl || ""));
  return match ? { mime: match[1], data: match[2] } : null;
}

/**
 * Génère une image avec Gemini (modèles image). Retourne `error` si quota/facturation.
 * @returns {Promise<{dataUrl: string, mime: string, error: string, model: string}>}
 */
export async function geminiImage({
  apiKey = "",
  prompt = "",
  system = "",
  reference = null,
  aspectRatio = "",
  models = [],
  temperature = 0.9,
  fetchImpl = fetch,
  timeoutMs = 90_000,
} = {}) {
  const key = String(apiKey || "").trim();
  if (!key) return { dataUrl: "", mime: "", error: "clé Gemini manquante", model: "" };
  const list = uniqueModels([
    process.env.GEMINI_IMAGE_MODEL || "",
    ...models,
    ...DEFAULT_IMAGE_MODELS,
    "gemini-2.0-flash-preview-image-generation",
  ]);
  const ref = typeof reference === "string" ? parseDataUrl(reference) : reference;
  const parts = [];
  if (ref?.data) parts.push({ inlineData: { mimeType: ref.mime || "image/png", data: ref.data } });
  parts.push({ text: prompt });

  let lastError = "";
  for (const candidate of list) {
    for (const withAspect of aspectRatio ? [true, false] : [false]) {
      try {
        const generationConfig = { responseModalities: ["TEXT", "IMAGE"], temperature };
        if (withAspect) generationConfig.imageConfig = { aspectRatio };
        const body = {
          contents: [{ role: "user", parts }],
          generationConfig,
        };
        if (system) body.system_instruction = { parts: [{ text: system }] };
        const response = await fetchImpl(`${BASE}/${encodeURIComponent(candidate)}:generateContent`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!response.ok) {
          const detail = await response.text().catch(() => "");
          if (response.status === 429) {
            return {
              dataUrl: "",
              mime: "",
              error: "quota Gemini images atteint (génération d'images payante, facturation requise)",
              model: candidate,
            };
          }
          lastError = `Gemini image HTTP ${response.status}${detail ? ` : ${detail.slice(0, 200)}` : ""}`;
          // 400 avec imageConfig : réessayer sans ; 404/400 modèle : modèle suivant.
          if (response.status === 400 && withAspect) continue;
          if (response.status === 404 || response.status === 400) break;
          return { dataUrl: "", mime: "", error: lastError, model: candidate };
        }
        const data = await response.json().catch(() => ({}));
        const inline = (data?.candidates?.[0]?.content?.parts || []).find((p) => p?.inlineData?.data)?.inlineData;
        if (inline?.data) {
          const mime = inline.mimeType || "image/png";
          return { dataUrl: `data:${mime};base64,${inline.data}`, mime, error: "", model: candidate };
        }
        lastError = "réponse Gemini sans image";
      } catch (error) {
        lastError = error instanceof Error ? error.message : "erreur réseau Gemini image";
      }
    }
  }
  return { dataUrl: "", mime: "", error: lastError || "génération d'image impossible", model: "" };
}
