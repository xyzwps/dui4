// Rasterizes the dui4 logo (see assets/dui4.svg) to transparent PNGs using
// signed-distance-field coverage, matching the project's PNG-icon convention.
// Canonical outputs:
//   bun assets/gen-logo.ts ico crates/dui4-qjs/dui4.ico \
//     32 npm/ui/src/assets/dui4-logo.png 64 crates/dui4-widgets/assets/dui4-icon.png
// Usage: bun assets/gen-logo.ts <size|ico> <outfile> [<size|ico> <outfile> ...]

import { deflateSync } from "node:zlib";
import { writeFileSync } from "node:fs";

type Rgba = [number, number, number, number];

// #0f172a -> #1e293b diagonal gradient along (4,4)->(44,44)
const BG_TOP: Rgba = [15, 23, 42, 255];
const BG_BOTTOM: Rgba = [30, 41, 59, 255];
const STROKE_UP: Rgba = [244, 114, 182, 255]; // #f472b6 short segment
const STROKE_DOWN: Rgba = [56, 189, 248, 255]; // #38bdf8 long segment
const DOT: Rgba = [255, 191, 31, 255]; // #ffbf1f node dot

const VIEW = 48; // SVG viewBox units

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

// Signed distance to a rounded rect centered at origin, half-size h, radius r.
function sdfRoundRect(px: number, py: number, h: number, r: number): number {
  const qx = Math.abs(px) - (h - r);
  const qy = Math.abs(py) - (h - r);
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdfSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number, hw: number): number {
  const abx = bx - ax;
  const aby = by - ay;
  const t = clamp(((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby), 0, 1);
  return Math.hypot(px - (ax + abx * t), py - (ay + aby * t)) - hw;
}

function sdfDisc(px: number, py: number, cx: number, cy: number, radius: number): number {
  return Math.hypot(px - cx, py - cy) - radius;
}

// Linear coverage from a pixel-space signed distance (1px transition band).
function coverage(dPx: number): number {
  return clamp(0.5 - dPx, 0, 1);
}

function render(size: number): Uint8Array {
  const s = size / VIEW;
  // Premultiplied RGBA accumulation, straight alpha at the end.
  const out = new Float64Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Sample at pixel center in viewBox units; AA via distance to pixel center.
      const px = (x + 0.5) / s;
      const py = (y + 0.5) / s;
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      const layer = (d: number, color: Rgba) => {
        const alpha = coverage(d * s);
        r = color[0] * alpha + r * (1 - alpha);
        g = color[1] * alpha + g * (1 - alpha);
        b = color[2] * alpha + b * (1 - alpha);
        a = 255 * alpha + a * (1 - alpha);
      };
      const t = clamp((px + py - 8) / 80, 0, 1);
      const bg: Rgba = [
        BG_TOP[0] + (BG_BOTTOM[0] - BG_TOP[0]) * t,
        BG_TOP[1] + (BG_BOTTOM[1] - BG_TOP[1]) * t,
        BG_TOP[2] + (BG_BOTTOM[2] - BG_TOP[2]) * t,
        255,
      ];
      layer(sdfRoundRect(px - 24, py - 24, 24, 12), bg);
      layer(sdfSegment(px, py, 11, 25, 20, 34, 3), STROKE_UP);
      layer(sdfSegment(px, py, 20, 34, 37, 14, 3), STROKE_DOWN);
      // Gap disc painted with the same gradient carves the strokes, then the node dot sits on top.
      layer(sdfDisc(px, py, 20, 34, 5.6), bg);
      layer(sdfDisc(px, py, 20, 34, 3.4), DOT);
      const i = (y * size + x) * 4;
      out[i] = r;
      out[i + 1] = g;
      out[i + 2] = b;
      out[i + 3] = a;
    }
  }
  const rgba = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const alpha = out[i * 4 + 3];
    const k = alpha > 0 ? 255 / alpha : 0;
    rgba[i * 4] = Math.round(clamp(out[i * 4] * k, 0, 255));
    rgba[i * 4 + 1] = Math.round(clamp(out[i * 4 + 1] * k, 0, 255));
    rgba[i * 4 + 2] = Math.round(clamp(out[i * 4 + 2] * k, 0, 255));
    rgba[i * 4 + 3] = Math.round(alpha);
  }
  return rgba;
}

function crc32(buf: Uint8Array): number {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const body = new Uint8Array(4 + data.length);
  body.set(data, 4);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  const crc = new Uint8Array(4);
  const value = crc32(body);
  crc[0] = value >>> 24;
  crc[1] = (value >>> 16) & 255;
  crc[2] = (value >>> 8) & 255;
  crc[3] = value & 255;
  const len = new Uint8Array(4);
  len[0] = data.length >>> 24;
  len[1] = (data.length >>> 16) & 255;
  len[2] = (data.length >>> 8) & 255;
  len[3] = data.length & 255;
  const out = new Uint8Array(4 + body.length + 4);
  out.set(len, 0);
  out.set(body, 4);
  out.set(crc, 4 + body.length);
  return out;
}

function encodePng(size: number, rgba: Uint8Array): Uint8Array {
  const ihdr = new Uint8Array(13);
  const putU32 = (at: number, v: number) => {
    ihdr[at] = v >>> 24;
    ihdr[at + 1] = (v >>> 16) & 255;
    ihdr[at + 2] = (v >>> 8) & 255;
    ihdr[at + 3] = v & 255;
  };
  putU32(0, size);
  putU32(4, size);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  // PNG scanlines with filter byte 0.
  const stride = size * 4;
  const raw = new Uint8Array(size * (stride + 1));
  for (let y = 0; y < size; y++) raw.set(rgba.subarray(y * stride, (y + 1) * stride), y * (stride + 1) + 1);
  const parts = [chunk("IHDR", ihdr), chunk("IDAT", new Uint8Array(deflateSync(raw))), chunk("IEND", new Uint8Array(0))];
  const signature = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
  const total = signature.length + parts.reduce((n, p) => n + p.length, 0);
  const png = new Uint8Array(total);
  png.set(signature, 0);
  let at = signature.length;
  for (const p of parts) {
    png.set(p, at);
    at += p.length;
  }
  return png;
}

// PNG-compressed ICO (Vista+), one entry per raster size; 256 is encoded as 0.
function encodeIco(sizes: number[]): Uint8Array {
  const images = sizes.map((size) => ({ size, png: encodePng(size, render(size)) }));
  const headerSize = 6 + images.length * 16;
  const total = headerSize + images.reduce((n, im) => n + im.png.length, 0);
  const out = new Uint8Array(total);
  const u16 = (at: number, v: number) => {
    out[at] = v & 255;
    out[at + 1] = v >>> 8;
  };
  const u32 = (at: number, v: number) => {
    out[at] = v & 255;
    out[at + 1] = (v >>> 8) & 255;
    out[at + 2] = (v >>> 16) & 255;
    out[at + 3] = (v >>> 24) & 255;
  };
  u16(2, 1);
  u16(4, images.length);
  let offset = headerSize;
  images.forEach((im, i) => {
    const entry = 6 + i * 16;
    out[entry] = im.size >= 256 ? 0 : im.size;
    out[entry + 1] = im.size >= 256 ? 0 : im.size;
    u16(entry + 4, 1);
    u16(entry + 6, 32);
    u32(entry + 8, im.png.length);
    u32(entry + 12, offset);
    out.set(im.png, offset);
    offset += im.png.length;
  });
  return out;
}

const args = process.argv.slice(2);
if (args.length === 0 || args.length % 2 !== 0) {
  console.error("Usage: bun assets/gen-logo.ts <size|ico> <outfile> [...]");
  process.exit(1);
}
for (let i = 0; i < args.length; i += 2) {
  const sizeArg = args[i];
  const file = args[i + 1];
  if (sizeArg === "ico") {
    writeFileSync(file, encodeIco([16, 32, 48, 64, 128, 256]));
    console.log(`wrote ${file} (ico 16/32/48/64/128/256)`);
    continue;
  }
  const size = Number(sizeArg);
  if (!Number.isInteger(size) || size < 16) {
    console.error(`Invalid size: ${sizeArg}`);
    process.exit(1);
  }
  writeFileSync(file, encodePng(size, render(size)));
  console.log(`wrote ${file} (${size}x${size})`);
}
