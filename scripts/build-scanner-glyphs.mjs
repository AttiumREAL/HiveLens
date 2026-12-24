// Draws the quantity characters in Source Sans Bold, the typeface the game uses, as extra shapes to compare with.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { resolve } from 'node:path';
import sharp from 'sharp';
// The drawing library needs a plain font file, so the web font is unpacked first.
function unpack(from, to) {
  const b = readFileSync(from), n = b.readUInt16BE(12);
  const head = Buffer.alloc(12 + n * 16), parts = [];
  let at = head.length;
  b.copy(head, 0, 4, 8); head.writeUInt16BE(n, 4);
  const p = 2 ** Math.floor(Math.log2(n)); head.writeUInt16BE(p * 16, 6); head.writeUInt16BE(Math.log2(p), 8); head.writeUInt16BE((n - p) * 16, 10);
  for (let i = 0; i < n; i++) {
    const e = 44 + i * 20, [off, comp, len, sum] = [4, 8, 12, 16].map((k) => b.readUInt32BE(e + k));
    const raw = b.subarray(off, off + comp), data = comp < len ? inflateSync(raw) : raw;
    b.copy(head, 12 + i * 16, e, e + 4); head.writeUInt32BE(sum, 16 + i * 16); head.writeUInt32BE(at, 20 + i * 16); head.writeUInt32BE(len, 24 + i * 16);
    const pad = Buffer.alloc((4 - (len % 4)) % 4); parts.push(data, pad); at += len + pad.length;
  }
  writeFileSync(to, Buffer.concat([head, ...parts]));
}
mkdirSync('wiki-cache', { recursive: true });
const fontfile = resolve('wiki-cache/source-sans-bold.ttf');
unpack('node_modules/@fontsource/source-sans-3/files/source-sans-3-latin-700-normal.woff', fontfile);
const GW = 10, GH = 14, out = [];
for (const c of '0123456789/x') for (const weight of [0, 6]) {
  const t = await sharp({ text: { text: c, font: 'Source Sans 3 Bold 150', fontfile, dpi: 72 } }).extractChannel(0).toBuffer({ resolveWithObject: true });
  let img = sharp(t.data, { raw: { width: t.info.width, height: t.info.height, channels: 1 } });
  // The game's outline covers a little of each character, so a thinner copy is added.
  if (weight) img = img.blur(weight).threshold(170);
  const { data, info } = await img.toColourspace('b-w').raw().toBuffer({ resolveWithObject: true });
  let [l, r, a, b] = [1e9, 0, 1e9, 0];
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) if (data[(y * info.width + x) * info.channels] > 127) { l = Math.min(l, x); r = Math.max(r, x); a = Math.min(a, y); b = Math.max(b, y); }
  const w = r - l + 1, h = b - a + 1;
  const px = await sharp(data, { raw: info }).extract({ left: l, top: a, width: w, height: h }).resize(GW, GH, { fit: 'fill', kernel: 'linear' }).toColourspace('b-w').extractChannel(0).raw().toBuffer();
  out.push({ c, aspect: +(w / h).toFixed(3), px: [...px], from: 'font' });
}
writeFileSync('scanner/data/font.json', JSON.stringify(out));
console.log(out.map((g) => `${g.c}:${g.aspect}`).join(' '));
