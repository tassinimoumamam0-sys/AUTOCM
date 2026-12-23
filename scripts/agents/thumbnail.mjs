/**
 * Agent 4 — Miniature / Thumbnail Designer.
 * Fort CTR : contraste élevé, expression Nova, texte court lisible, cohérence bleue Nova.
 * Rendu SVG (texte vectoriel lisible) converti en PNG par rsvg-convert dans le workflow.
 */
import { NOVA_PALETTE, escapeXml, renderNovaSvg } from "./nova.mjs";

const STOPWORDS = new Set([
  "le", "la", "les", "un", "une", "des", "de", "du", "et", "en", "à", "a", "au", "aux", "pour",
  "avec", "sans", "sur", "dans", "par", "ce", "cette", "ces", "est", "sont", "que", "qui", "quoi",
  "the", "a", "an", "and", "or", "of", "to", "in", "on", "for", "with", "is", "are", "this", "that",
]);

export function shortThumbnailText({ title = "", thumbnailText = "", language = "fr" } = {}) {
  const source = String(thumbnailText || title || "")
    .replace(/[#*_`"“”«»:;,.!?()[\]]/g, " ")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  const words = source.split(/\s+/).filter(Boolean);
  const meaningful = words.filter((w) => !STOPWORDS.has(w.toLowerCase()));
  // Texte fourni par le scénariste : conservé tel quel (mots courts compris) ; titre : mots porteurs.
  const picked = (thumbnailText ? words : meaningful.length >= 2 ? meaningful : words).slice(0, 4);
  let text = picked.join(" ").toUpperCase();
  if (text.length > 26) {
    const trimmed = [];
    let length = 0;
    for (const word of picked) {
      if (length + word.length + 1 > 26) break;
      trimmed.push(word);
      length += word.length + 1;
    }
    text = trimmed.join(" ").toUpperCase();
  }
  if (!text) text = language === "en" ? "MUST SEE" : "À VOIR";
  return text;
}

function hexToRgb(hex) {
  const value = String(hex || "").replace("#", "");
  const full = value.length === 3 ? value.replace(/(.)/g, "$1$1") : value.padEnd(6, "0");
  const n = parseInt(full.slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function relativeLuminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a, b) {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const light = Math.max(la, lb);
  const dark = Math.min(la, lb);
  return (light + 0.05) / (dark + 0.05);
}

function wrapUppercase(text, maxChars = 12, maxLines = 2) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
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
  return lines.slice(0, maxLines);
}

function novaBustSvg(cx, cy, s = 1) {
  return `<g transform="translate(${cx} ${cy}) scale(${s})">
    <ellipse cx="0" cy="330" rx="330" ry="90" fill="#1d4ed8" opacity="0.35"/>
    <path d="M-250 150 Q0 -30 250 150 L290 430 Q0 500 -290 430 Z" fill="#1d4ed8"/>
    <path d="M-46 40 L0 150 L46 40 L0 -10 Z" fill="#ffffff"/>
    <rect x="-60" y="440" width="120" height="40" rx="20" fill="#93c5fd"/>
    <circle cx="0" cy="-60" r="170" fill="#f1c7a5"/>
    <path d="M-178 -96 Q-190 -250 0 -258 Q190 -250 178 -96 Q130 -180 0 -188 Q-130 -180 -178 -96 Z" fill="#0f2a6b"/>
    <path d="M-95 -220 Q-28 -258 42 -236 Q-14 -214 -62 -190 Z" fill="#3b82f6"/>
    <ellipse cx="-62" cy="-64" rx="20" ry="25" fill="#0b1220"/>
    <ellipse cx="62" cy="-64" rx="20" ry="25" fill="#0b1220"/>
    <circle cx="-56" cy="-72" r="6" fill="#ffffff"/>
    <circle cx="68" cy="-72" r="6" fill="#ffffff"/>
    <path d="M-104 -104 Q-62 -130 -26 -110" stroke="#0f2a6b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <path d="M26 -110 Q62 -130 104 -104" stroke="#0f2a6b" stroke-width="14" fill="none" stroke-linecap="round"/>
    <path d="M-62 30 Q0 96 62 30" stroke="#9a3412" stroke-width="18" fill="none" stroke-linecap="round"/>
  </g>`;
}

/**
 * Compose la miniature : fond (image IA ou décor vectoriel), voile sombre, Nova, texte court très contrasté.
 */
export function renderThumbnailSvg({
  text = "",
  width = 1280,
  height = 720,
  aspect = "16:9",
  backgroundDataUrl = "",
  variant = 0,
} = {}) {
  const vertical = aspect === "9:16" || height > width;
  const w = Math.max(320, Math.round(vertical ? height * (9 / 16) : width));
  const h = Math.max(320, Math.round(vertical ? width * (16 / 9) : height));
  if (vertical && width > height) {
    // Paramètres inversés : on impose 1080x1920.
  }
  const W = vertical ? 1080 : 1280;
  const H = vertical ? 1920 : 720;
  const lines = wrapUppercase(text, vertical ? 11 : 12, vertical ? 3 : 2);
  const baseFont = vertical ? 150 : 136;
  const fontSize = Math.min(baseFont, Math.floor((W * 0.5) / Math.max(6, Math.max(...lines.map((l) => l.length), 1)) * 1.55));
  const textColor = NOVA_PALETTE.yellow;
  const outline = "#050b1a";
  const textX = vertical ? W * 0.5 : W * 0.055;
  const anchor = vertical ? "middle" : "start";
  const firstY = vertical ? H * 0.2 : H * 0.42;

  const background = backgroundDataUrl
    ? `<image href="${escapeXml(backgroundDataUrl)}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="xMidYMid slice"/>`
    : renderNovaSvg({ width: W, height: H, variant, environment: "", caption: "" }).replace(
        /^<svg[^>]*>|<\/svg>$/g,
        "",
      );

  const overlays = backgroundDataUrl
    ? vertical
      ? `<rect width="${W}" height="${H}" fill="#050b1a" opacity="0.28"/><rect y="${H * 0.62}" width="${W}" height="${H * 0.38}" fill="#050b1a" opacity="0.72"/>`
      : `<rect width="${W * 0.66}" height="${H}" fill="#050b1a" opacity="0.74"/><rect width="${W}" height="${H}" fill="url(#vig)"/>`
    : vertical
      ? `<rect y="${H * 0.58}" width="${W}" height="${H * 0.42}" fill="#050b1a" opacity="0.6"/>`
      : `<rect width="${W * 0.62}" height="${H}" fill="#050b1a" opacity="0.62"/>`;

  const textSvg = lines
    .map((line, i) => {
      const y = firstY + i * fontSize * 1.02;
      return `<text x="${textX}" y="${y}" text-anchor="${anchor}" font-family="DejaVu Sans, Liberation Sans, Arial Black, sans-serif" font-weight="900" font-size="${fontSize}" fill="${textColor}" stroke="${outline}" stroke-width="${Math.max(8, Math.round(fontSize * 0.09))}" stroke-linejoin="round" paint-order="stroke">${escapeXml(line)}</text>`;
    })
    .join("");

  const nova =
    !backgroundDataUrl
      ? ""
      : vertical
        ? novaBustSvg(W * 0.72, H * 0.56, 0.78)
        : novaBustSvg(W * 0.8, H * 0.52, 0.8);

  const badge = `<g transform="translate(${vertical ? W * 0.07 : W * 0.055} ${vertical ? H * 0.07 : H * 0.075})">
    <rect width="${vertical ? 200 : 190}" height="62" rx="31" fill="#1d4ed8"/>
    <text x="${vertical ? 100 : 95}" y="43" text-anchor="middle" font-family="DejaVu Sans, Arial, sans-serif" font-weight="700" font-size="34" fill="#ffffff">NOVA</text>
  </g>`;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
    <defs><radialGradient id="vig" cx="50%" cy="50%" r="75%"><stop offset="0.55" stop-color="#050b1a" stop-opacity="0"/><stop offset="1" stop-color="#050b1a" stop-opacity="0.65"/></radialGradient></defs>
    ${background}
    ${overlays}
    ${nova}
    ${badge}
    ${textSvg}
  </svg>`;
}

export function validateThumbnail({ svg = "", text = "", width = 1280, height = 720 } = {}) {
  const issues = [];
  const clean = String(text || "").trim();
  const words = clean.split(/\s+/).filter(Boolean);
  if (!clean) issues.push("texte de miniature vide");
  if (words.length > 4) issues.push(`miniature : ${words.length} mots (maximum 4)`);
  if (clean.length > 26) issues.push("miniature : texte trop long (26 caractères maximum)");
  if (!/width="\d+" height="\d+"/.test(svg) || !svg.includes("<svg")) issues.push("miniature : SVG invalide");
  const ratio = contrastRatio(NOVA_PALETTE.yellow, "#050b1a");
  if (ratio < 4.5) issues.push(`miniature : contraste insuffisant (${ratio.toFixed(1)}:1)`);
  if (String(svg).length > 2_000_000) issues.push("miniature : fichier trop lourd");
  const [w, h] = /width="(\d+)" height="(\d+)"/.exec(svg)?.slice(1).map(Number) || [width, height];
  if (w < 640 || h < 360) issues.push("miniature : dimensions trop petites");
  return { ok: issues.length === 0, issues, contrast: Number(ratio.toFixed(2)), width: w, height: h };
}

export function generateThumbnail({
  title = "",
  thumbnailText = "",
  language = "fr",
  aspect = "16:9",
  backgroundDataUrl = "",
  variant = 0,
} = {}) {
  const text = shortThumbnailText({ title, thumbnailText, language });
  const svg = renderThumbnailSvg({ text, aspect, backgroundDataUrl, variant });
  const check = validateThumbnail({ svg, text });
  return { text, svg, ...check };
}
