/**
 * Personnage "Nova" : Character Sheet fixe (bleu) + rendus de repli locaux (SVG et PNG).
 * Le rendu local ne dépend d'aucune API, d'aucune clé et d'aucun réseau.
 */
import zlib from "node:zlib";

export const NOVA_PALETTE = {
  blue: "#1d4ed8",
  blueLight: "#3b82f6",
  bluePale: "#93c5fd",
  navy: "#0b1220",
  hair: "#0f2a6b",
  skin: "#f1c7a5",
  white: "#ffffff",
  yellow: "#facc15",
};

export const NOVA_CHARACTER_SHEET =
  "Nova, young adult character, same identity in every image: short dark-blue hair with electric-blue highlights, bright blue eyes, friendly confident smile, royal-blue bomber jacket with white trim, white t-shirt, dark jeans, white sneakers. Fixed face shape, skin tone, age, proportions and outfit. Never change Nova identity, never add text, logo or watermark.";

export const NOVA_ENVIRONMENTS = [
  "bright modern office with large windows",
  "lively city street in daylight",
  "cozy café near a window",
  "creative workshop with tools and sketches",
  "green park in warm sunlight",
  "clean minimal photo studio",
  "rooftop terrace at sunset",
  "quiet library with wooden shelves",
  "contemporary coworking space",
  "colorful buzzing market",
  "in front of a red brick wall",
  "bright modern kitchen",
];

export function environmentFor(slot = 0, extra = "") {
  const n = NOVA_ENVIRONMENTS.length;
  const index = ((Math.abs(Math.trunc(Number(slot) || 0)) % n) + n) % n;
  const base = NOVA_ENVIRONMENTS[index];
  return extra ? `${base}, ${extra}` : base;
}

/** Prompt visuel cohérent : Character Sheet Nova + environnement + style + format. */
export function novaScenePrompt({
  environment = "",
  action = "",
  stylePrompt = "photographie réaliste, lumière naturelle",
  aspect = "9:16",
  extra = "",
} = {}) {
  const env = environment || environmentFor(0);
  return `${NOVA_CHARACTER_SHEET} Scene: Nova ${action ? `${action}, ` : ""}in ${env}. Style: ${stylePrompt}. Composition verticale ${aspect}, sujet nets, arrière-plan lisible, aucun texte, aucun logo, aucun filigrane.${extra ? ` ${extra}` : ""}`;
}

export function escapeXml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function hashString(value) {
  let h = 2166136261;
  const text = String(value ?? "");
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function wrapText(text, maxChars) {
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

/* ------------------------------------------------------------------ */
/* Rendu SVG (miniatures, aperçus, repli si PNG non souhaité)          */
/* ------------------------------------------------------------------ */

export function renderNovaSvg({
  width = 1080,
  height = 1920,
  variant = 0,
  environment = "",
  backgroundDataUrl = "",
  caption = "",
  overlay = false,
} = {}) {
  const w = Math.max(64, Math.round(width));
  const h = Math.max(64, Math.round(height));
  const seed = hashString(`${variant}|${environment}`);
  const rand = rng(seed);
  const env = environment || NOVA_ENVIRONMENTS[seed % NOVA_ENVIRONMENTS.length];
  const id = `g${seed.toString(36)}`;
  const horizon = Math.round(h * 0.62);
  const layers = [];

  if (backgroundDataUrl) {
    layers.push(
      `<image href="${escapeXml(backgroundDataUrl)}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="xMidYMid slice"/>`,
    );
    if (overlay) {
      layers.push(
        `<defs><linearGradient id="${id}o" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#050b1a" stop-opacity="0.88"/><stop offset="0.62" stop-color="#050b1a" stop-opacity="0.35"/><stop offset="1" stop-color="#050b1a" stop-opacity="0"/></linearGradient></defs>`,
        `<rect width="${w}" height="${h}" fill="url(#${id}o)"/>`,
      );
    }
  } else {
    const hue = seed % 3;
    const skyA = hue === 0 ? "#0b1e4d" : hue === 1 ? "#123a6b" : "#2a1a5e";
    const skyB = hue === 2 ? "#f59e0b" : "#60a5fa";
    layers.push(
      `<defs><linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skyA}"/><stop offset="0.62" stop-color="${skyB}"/><stop offset="1" stop-color="#0b1220"/></linearGradient></defs>`,
      `<rect width="${w}" height="${h}" fill="url(#${id}s)"/>`,
      `<circle cx="${Math.round(w * (0.2 + rand() * 0.6))}" cy="${Math.round(h * 0.18)}" r="${Math.round(w * 0.09)}" fill="#fde68a" opacity="0.85"/>`,
    );
    // Silhouette d'environnement (immeubles / arbres / étals) déterministe.
    const count = 7 + Math.floor(rand() * 5);
    for (let i = 0; i < count; i += 1) {
      const bw = w / count;
      const bh = h * (0.08 + rand() * 0.18);
      const x = Math.round(i * bw);
      layers.push(
        `<rect x="${x}" y="${Math.round(horizon - bh)}" width="${Math.round(bw * 0.86)}" height="${Math.round(bh)}" fill="${i % 2 ? "#0f172a" : "#1e3a8a"}" opacity="0.72"/>`,
      );
    }
    layers.push(`<rect x="0" y="${horizon}" width="${w}" height="${h - horizon}" fill="#0b1220"/>`);
    layers.push(
      `<ellipse cx="${w / 2}" cy="${h - Math.round(h * 0.06)}" rx="${Math.round(w * 0.42)}" ry="${Math.round(h * 0.05)}" fill="#1d4ed8" opacity="0.35"/>`,
    );
  }

  // Nova : personnage vectoriel fixe (mêmes couleurs, mêmes proportions).
  const cx = w / 2;
  const footY = h * 0.94;
  const scale = Math.min(w, h) / 1080;
  const bodyTop = footY - 560 * scale;
  layers.push(
    `<g id="${id}n" transform="translate(${cx} ${bodyTop}) scale(${scale})">`,
    // jambes + baskets
    `<rect x="-120" y="330" width="92" height="230" rx="36" fill="#1e293b"/>`,
    `<rect x="28" y="330" width="92" height="230" rx="36" fill="#1e293b"/>`,
    `<rect x="-136" y="540" width="124" height="42" rx="21" fill="#ffffff"/>`,
    `<rect x="12" y="540" width="124" height="42" rx="21" fill="#ffffff"/>`,
    // veste bleue
    `<path d="M-175 70 Q0 -10 175 70 L200 330 Q0 380 -200 330 Z" fill="#1d4ed8"/>`,
    `<path d="M-30 20 L0 90 L30 20 L0 -10 Z" fill="#ffffff"/>`,
    `<rect x="-200" y="300" width="400" height="26" rx="13" fill="#93c5fd"/>`,
    // bras
    `<rect x="-238" y="95" width="74" height="230" rx="37" fill="#1d4ed8"/>`,
    `<rect x="164" y="95" width="74" height="230" rx="37" fill="#1d4ed8"/>`,
    // tête
    `<circle cx="0" cy="-10" r="126" fill="#f1c7a5"/>`,
    // cheveux bleu foncé + mèches électriques
    `<path d="M-132 -36 Q-140 -172 0 -176 Q140 -172 132 -36 Q96 -104 0 -108 Q-96 -104 -132 -36 Z" fill="#0f2a6b"/>`,
    `<path d="M-70 -150 Q-20 -182 30 -166 Q-10 -150 -46 -132 Z" fill="#3b82f6"/>`,
    // yeux, sourcils, sourire
    `<ellipse cx="-46" cy="-14" rx="13" ry="16" fill="#0b1220"/><ellipse cx="46" cy="-14" rx="13" ry="16" fill="#0b1220"/>`,
    `<circle cx="-42" cy="-19" r="4" fill="#ffffff"/><circle cx="50" cy="-19" r="4" fill="#ffffff"/>`,
    `<path d="M-76 -46 Q-46 -62 -20 -48" stroke="#0f2a6b" stroke-width="10" fill="none" stroke-linecap="round"/>`,
    `<path d="M20 -48 Q46 -62 76 -46" stroke="#0f2a6b" stroke-width="10" fill="none" stroke-linecap="round"/>`,
    `<path d="M-40 34 Q0 72 40 34" stroke="#9a3412" stroke-width="12" fill="none" stroke-linecap="round"/>`,
    `</g>`,
  );

  if (caption) {
    const shortSide = Math.min(w, h);
    const fontSize = Math.round(shortSide * 0.062);
    const maxChars = Math.max(12, Math.floor((w * 0.86) / (fontSize * 0.56)));
    const lines = wrapText(caption, maxChars).slice(0, 3);
    const bandHeight = lines.length * fontSize * 1.25 + fontSize * 1.1;
    const bandY = h - bandHeight - Math.round(h * 0.03);
    layers.push(
      `<rect x="${Math.round(w * 0.05)}" y="${bandY}" width="${Math.round(w * 0.9)}" height="${bandHeight}" rx="${Math.round(fontSize * 0.4)}" fill="#050b1a" opacity="0.82"/>`,
    );
    lines.forEach((line, i) => {
      layers.push(
        `<text x="${w / 2}" y="${bandY + fontSize * (1.15 + i * 1.25)}" text-anchor="middle" font-family="DejaVu Sans, Liberation Sans, Arial, sans-serif" font-weight="700" font-size="${fontSize}" fill="#ffffff">${escapeXml(line)}</text>`,
      );
    });
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${layers.join("")}</svg>`;
}

/* ------------------------------------------------------------------ */
/* Rendu PNG local (pur JS, sans dépendance) — publiable partout      */
/* ------------------------------------------------------------------ */

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function hexToRgb(hex) {
  const value = hex.replace("#", "");
  const n = parseInt(value.length === 3 ? value.replace(/(.)/g, "$1$1") : value, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a, b, t) {
  return Math.round(a + (b - a) * Math.max(0, Math.min(1, t)));
}

/** Dessine le personnage Nova et un décor abstrait dans un buffer RGBA, puis encode en PNG. */
export function renderNovaPng({
  width = 1080,
  height = 1350,
  variant = 0,
  environment = "",
  caption = "",
} = {}) {
  const w = Math.max(48, Math.round(width));
  const h = Math.max(48, Math.round(height));
  const pixels = new Uint8Array(w * h * 4);
  const seed = hashString(`${variant}|${environment}`);
  const rand = rng(seed);

  const put = (x, y, rgb, alpha = 1) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    const a = Math.max(0, Math.min(1, alpha));
    pixels[i] = Math.round(pixels[i] * (1 - a) + rgb[0] * a);
    pixels[i + 1] = Math.round(pixels[i + 1] * (1 - a) + rgb[1] * a);
    pixels[i + 2] = Math.round(pixels[i + 2] * (1 - a) + rgb[2] * a);
    pixels[i + 3] = 255;
  };
  const rect = (x0, y0, rw, rh, rgb, alpha = 1) => {
    for (let y = Math.max(0, Math.round(y0)); y < Math.min(h, Math.round(y0 + rh)); y += 1) {
      for (let x = Math.max(0, Math.round(x0)); x < Math.min(w, Math.round(x0 + rw)); x += 1) put(x, y, rgb, alpha);
    }
  };
  const circle = (cx, cy, r, rgb, alpha = 1) => {
    const r2 = r * r;
    for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y += 1) {
      for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x += 1) {
        if ((x - cx) ** 2 + (y - cy) ** 2 <= r2) put(x, y, rgb, alpha);
      }
    }
  };
  const ellipse = (cx, cy, rx, ry, rgb, alpha = 1) => {
    for (let y = Math.max(0, Math.floor(cy - ry)); y <= Math.min(h - 1, Math.ceil(cy + ry)); y += 1) {
      for (let x = Math.max(0, Math.floor(cx - rx)); x <= Math.min(w - 1, Math.ceil(cx + rx)); x += 1) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) put(x, y, rgb, alpha);
      }
    }
  };

  // 1. Décor : dégradé vertical + soleil + immeubles + sol.
  const palettes = [
    [hexToRgb("#0b1e4d"), hexToRgb("#60a5fa")],
    [hexToRgb("#123a6b"), hexToRgb("#93c5fd")],
    [hexToRgb("#2a1a5e"), hexToRgb("#f59e0b")],
  ];
  const [top, bottom] = palettes[seed % palettes.length];
  const horizon = Math.round(h * 0.64);
  for (let y = 0; y < h; y += 1) {
    const t = y < horizon ? y / horizon : 1;
    const rgb = [mix(top[0], bottom[0], t), mix(top[1], bottom[1], t), mix(top[2], bottom[2], t)];
    for (let x = 0; x < w; x += 1) put(x, y, rgb, 1);
  }
  circle(w * (0.2 + rand() * 0.6), h * 0.16, w * 0.085, [253, 230, 138], 0.9);
  const count = 6 + Math.floor(rand() * 4);
  const bw = w / count;
  for (let i = 0; i < count; i += 1) {
    const bh = h * (0.1 + rand() * 0.18);
    rect(i * bw, horizon - bh, bw * 0.86, bh, i % 2 ? [15, 23, 42] : [30, 58, 138], 0.8);
    // fenêtres
    const rows = Math.max(1, Math.floor(bh / (h * 0.05)));
    for (let r = 0; r < rows; r += 1) {
      for (let c = 0; c < 2; c += 1) {
        rect(i * bw + bw * (0.12 + c * 0.4), horizon - bh + (r + 0.3) * (bh / rows), bw * 0.2, bh / rows * 0.35, [253, 224, 71], 0.75);
      }
    }
  }
  rect(0, horizon, w, h - horizon, hexToRgb("#0b1220"), 1);
  ellipse(w / 2, h * 0.95, w * 0.42, h * 0.05, hexToRgb("#1d4ed8"), 0.4);

  // 2. Nova (mêmes proportions que le SVG).
  const s = Math.min(w / 1080, h / 1080) * 1.05;
  const cx = w / 2;
  const topY = h * 0.93 - 600 * s;
  const X = (v) => cx + v * s;
  const Y = (v) => topY + v * s;
  const R = (x0, y0, rw, rh, rgb, alpha = 1) => rect(X(x0), Y(y0), rw * s, rh * s, rgb, alpha);
  // jambes + baskets
  R(-120, 330, 92, 230, hexToRgb("#1e293b"));
  R(28, 330, 92, 230, hexToRgb("#1e293b"));
  R(-136, 540, 124, 42, hexToRgb("#ffffff"));
  R(12, 540, 124, 42, hexToRgb("#ffffff"));
  // veste bleue + col + bande
  R(-175, 80, 350, 250, hexToRgb("#1d4ed8"));
  ellipse(X(0), Y(80), 180 * s, 70 * s, hexToRgb("#1d4ed8"));
  R(-30, 20, 60, 60, hexToRgb("#ffffff"));
  R(-195, 300, 390, 26, hexToRgb("#93c5fd"));
  // bras
  R(-238, 95, 74, 230, hexToRgb("#1d4ed8"));
  R(164, 95, 74, 230, hexToRgb("#1d4ed8"));
  // tête
  circle(X(0), Y(-10), 126 * s, hexToRgb("#f1c7a5"));
  // cheveux
  ellipse(X(0), Y(-98), 134 * s, 82 * s, hexToRgb("#0f2a6b"));
  ellipse(X(40), Y(-150), 46 * s, 18 * s, hexToRgb("#3b82f6"), 0.95);
  // yeux + reflets + sourire
  ellipse(X(-46), Y(-14), 13 * s, 16 * s, hexToRgb("#0b1220"));
  ellipse(X(46), Y(-14), 13 * s, 16 * s, hexToRgb("#0b1220"));
  circle(X(-42), Y(-19), 4 * s, hexToRgb("#ffffff"));
  circle(X(50), Y(-19), 4 * s, hexToRgb("#ffffff"));
  ellipse(X(0), Y(42), 34 * s, 10 * s, hexToRgb("#9a3412"));
  ellipse(X(0), Y(37), 32 * s, 8 * s, hexToRgb("#f1c7a5"));

  // 3. Bandeau de légende (bandes de couleur, pas de texte raster).
  if (caption) {
    const bandH = Math.round(h * 0.12);
    rect(0, h - bandH, w, bandH, hexToRgb("#050b1a"), 0.82);
    rect(w * 0.08, h - bandH + bandH * 0.24, w * 0.84, bandH * 0.14, hexToRgb("#3b82f6"), 0.9);
    rect(w * 0.08, h - bandH + bandH * 0.52, w * 0.58, bandH * 0.14, hexToRgb("#e2e8f0"), 0.9);
  }

  // 4. Encodage PNG.
  const raw = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y += 1) {
    const rowStart = y * (w * 4 + 1);
    raw[rowStart] = 0;
    raw.set(pixels.subarray(y * w * 4, (y + 1) * w * 4), rowStart + 1);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", zlib.deflateSync(raw, { level: 6 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
  return { buffer: png, dataUrl: `data:image/png;base64,${png.toString("base64")}`, mime: "image/png" };
}

export function svgToDataUrl(svg) {
  return `data:image/svg+xml;base64,${Buffer.from(String(svg), "utf8").toString("base64")}`;
}

export function isSvgDataUrl(value) {
  return typeof value === "string" && value.startsWith("data:image/svg+xml");
}
