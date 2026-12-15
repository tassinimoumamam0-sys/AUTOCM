const fs = require("fs");
const zlib = require("zlib");

const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const value of buf) c = TABLE[(c ^ value) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])));
  return Buffer.concat([length, typeBuf, data, crc]);
}

function encodePng(width, height, rgba) {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function segDist(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const t = clamp01((wx * vx + wy * vy) / (vx * vx + vy * vy));
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t));
}

function render(size) {
  const px = Buffer.alloc(size * size * 4);
  const ss = 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = ((x + (sx + 0.5) / ss) / size) * 2 - 1;
          const v = ((y + (sy + 0.5) / ss) / size) * 2 - 1;
          let cr = 11, cg = 18, cb = 32, ca = 255;
          const qx = Math.abs(u) - 0.78 + 0.2;
          const qy = Math.abs(v) - 0.78 + 0.2;
          const outside = Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - 0.2;
          if (outside < 0) {
            const t = clamp01((u + v + 2) / 4);
            cr = Math.round(99 * (1 - t) + 6 * t);
            cg = Math.round(102 * (1 - t) + 182 * t);
            cb = Math.round(241 * (1 - t) + 212 * t);
          }
          const d = Math.min(
            segDist(u, v, 0, -0.44, -0.4, 0.42),
            segDist(u, v, 0, -0.44, 0.4, 0.42),
            segDist(u, v, -0.22, 0.12, 0.22, 0.12),
          );
          if (outside < 0 && d < 0.085) {
            cr = 255;
            cg = 255;
            cb = 255;
          }
          r += cr;
          g += cg;
          b += cb;
          a += ca;
        }
      }
      const i = (y * size + x) * 4;
      px[i] = Math.round(r / (ss * ss));
      px[i + 1] = Math.round(g / (ss * ss));
      px[i + 2] = Math.round(b / (ss * ss));
      px[i + 3] = Math.round(a / (ss * ss));
    }
  }
  return encodePng(size, size, px);
}

fs.writeFileSync("public/icon-192.png", render(192));
fs.writeFileSync("public/icon-512.png", render(512));
fs.writeFileSync("public/apple-touch-icon.png", render(180));
console.log("icons written");
