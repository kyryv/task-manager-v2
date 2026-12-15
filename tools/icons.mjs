// Draws the app icons (PNG) without any image library: deep-teal tile, a white check, a gold dot.
// Run: node tools/icons.mjs  → docs/icons/*.png and docs/icon.svg
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const BG = [0x1c, 0x3d, 0x4a], INK = [0xff, 0xff, 0xff], DOT = [0xff, 0xd7, 0x00], OK = [0x05, 0xbd, 0x0f];

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, px) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}
// Distances in a 0..1 square.
const sdRoundRect = (x, y, half, r) => { const qx = Math.abs(x - 0.5) - half + r, qy = Math.abs(y - 0.5) - half + r; return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r; };
const sdSegment = (x, y, ax, ay, bx, by) => { const pax = x - ax, pay = y - ay, bax = bx - ax, bay = by - ay; const h = Math.max(0, Math.min(1, (pax * bax + pay * bay) / (bax * bax + bay * bay))); return Math.hypot(pax - bax * h, pay - bay * h); };

// content: scale < 1 shrinks the drawing into the maskable safe zone; tile: false = full-bleed background
function draw(size, { scale = 1, tile = true } = {}) {
  const px = Buffer.alloc(size * size * 4);
  const aa = 1 / size;
  const C = (v) => 0.5 + (v - 0.5) * scale;
  const check = [[C(0.27), C(0.53)], [C(0.43), C(0.69)], [C(0.70), C(0.39)]];
  const stroke = 0.075 * scale;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const x = (i + 0.5) / size, y = (j + 0.5) / size;
    let col = [0, 0, 0], a = 0;
    const bgCov = tile ? Math.max(0, Math.min(1, 0.5 - sdRoundRect(x, y, 0.5, 0.22) / aa)) : 1;
    if (bgCov > 0) { col = BG; a = bgCov; }
    const dCheck = Math.min(sdSegment(x, y, ...check[0], ...check[1]), sdSegment(x, y, ...check[1], ...check[2])) - stroke / 2;
    const ck = Math.max(0, Math.min(1, 0.5 - dCheck / aa)) * (a > 0 ? 1 : 0);
    col = col.map((c, k) => c * (1 - ck) + INK[k] * ck);
    const dDot = Math.hypot(x - C(0.775), y - C(0.235)) - 0.07 * scale;
    const dk = Math.max(0, Math.min(1, 0.5 - dDot / aa)) * (a > 0 ? 1 : 0);
    col = col.map((c, k) => c * (1 - dk) + DOT[k] * dk);
    const o = (j * size + i) * 4;
    px[o] = Math.round(col[0]); px[o + 1] = Math.round(col[1]); px[o + 2] = Math.round(col[2]); px[o + 3] = Math.round(a * 255);
  }
  return png(size, px);
}
mkdirSync('docs/icons', { recursive: true });
writeFileSync('docs/icons/icon-192.png', draw(192));
writeFileSync('docs/icons/icon-512.png', draw(512));
writeFileSync('docs/icons/maskable-512.png', draw(512, { scale: 0.72, tile: false }));
writeFileSync('docs/icons/apple-touch-icon.png', draw(180, { tile: false, scale: 0.8 }));
writeFileSync('docs/icon.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect width="32" height="32" rx="7" fill="#1C3D4A"/><path d="M8.6 17l5.2 5.1 8.6-9.6" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="24.8" cy="7.5" r="2.2" fill="#FFD700"/></svg>\n`);
void OK;
console.log('icons written');
