import type { CurrencyId } from '../types';
import type { TreeNode } from '../calculator/engine';
import { CURRENCY, getItem, loadAcquisition } from '../data';
import { duration, full, pct, percent } from '../utils/format';
import type { ShareModel } from './model';

export type Layout = 'compact' | 'detailed' | 'checklist' | 'shopping' | 'tree' | 'progress';
export type ImageTheme = 'dark' | 'light' | 'honey' | 'wiki';
export interface ImageOptions {
  layout: Layout; theme: ImageTheme; transparent: boolean; title: string; notes: string;
  itemImage: boolean; itemName: boolean; quantity: boolean; direct: boolean; raw: boolean; missing: boolean; tree: boolean; inventory: boolean; checklist: boolean; bars: boolean;
  time: boolean; tickets: boolean; honey: boolean; sources: boolean; brand: boolean;
}
type Toggle = Exclude<{ [K in keyof ImageOptions]: ImageOptions[K] extends boolean ? K : never }[keyof ImageOptions], 'transparent'>;
export const TOGGLES: [Toggle, string][] = [
  ['itemImage', 'Item image'], ['itemName', 'Item name'], ['quantity', 'Quantity'], ['direct', 'Direct ingredients'], ['raw', 'Raw materials'], ['missing', 'Missing materials'], ['tree', 'Crafting tree'],
  ['checklist', 'Checklist status'], ['bars', 'Progress bars'], ['inventory', 'Owned amounts'], ['time', 'Crafting time'], ['tickets', 'Ticket cost'], ['honey', 'Honey cost'], ['sources', 'How to obtain'], ['brand', 'Planner name'],
];
const off = { direct: false, raw: false, missing: false, tree: false, inventory: false, checklist: false, bars: false, time: false, tickets: false, honey: false, sources: false };
const base = { itemImage: true, itemName: true, quantity: true, brand: true, transparent: false, title: '', notes: '' };
export const LAYOUTS: Record<Layout, { label: string; options: Omit<ImageOptions, 'theme' | 'layout'> }> = {
  compact: { label: 'Compact', options: { ...base, ...off, raw: true } },
  detailed: { label: 'Detailed', options: { ...base, ...off, direct: true, raw: true, time: true, tickets: true, honey: true } },
  checklist: { label: 'Checklist', options: { ...base, ...off, checklist: true, bars: true } },
  shopping: { label: 'Shopping list', options: { ...base, ...off, missing: true, inventory: true, sources: true } },
  tree: { label: 'Crafting tree', options: { ...base, ...off, tree: true } },
  progress: { label: 'Progress card', options: { ...base, ...off, checklist: false, bars: true, missing: true } },
};

interface Palette { bg: string; card: string; line: string; text: string; dim: string; accent: string; good: string; part: string; bad: string; comb: string }
export const PALETTES: Record<ImageTheme, Palette> = {
  dark: { bg: '#151a16', card: '#1f2620', line: '#343e35', text: '#f3f0e4', dim: '#a5ad9f', accent: '#ffc93c', good: '#7fd184', part: '#ffc93c', bad: '#ff8f7a', comb: '#1b211c' },
  light: { bg: '#f6f3e8', card: '#ffffff', line: '#ddd6c2', text: '#26241c', dim: '#6b6656', accent: '#a86400', good: '#2c7a3a', part: '#a86400', bad: '#b93a22', comb: '#eee9d8' },
  honey: { bg: '#f7b52c', card: '#ffd569', line: '#d99412', text: '#3a2300', dim: '#6b4708', accent: '#6e3b00', good: '#1f6430', part: '#6e3b00', bad: '#9c2410', comb: '#efa81c' },
  wiki: { bg: '#02402e', card: '#0a4d39', line: '#3c7461', text: '#ffffff', dim: '#b9d2c8', accent: '#f6e27f', good: '#9be7a4', part: '#f6e27f', bad: '#ffb09f', comb: '#043a2a' },
};

export const WIDTH = 640;
/** Tallest single image in layout pixels. Longer content continues in another image. */
export const MAX_HEIGHT = 2000;
export const SCALE = 2;
const PAD = 32;
const FONT = '"Rubik Variable", Rubik, "Segoe UI", system-ui, sans-serif';
/** Required credit. Always drawn, whatever the options say. */
export const CREDIT = 'Item art © Onett (Bee Swarm Simulator). Data and images via the Bee Swarm Simulator Wiki, CC BY-SA.';

type Ctx = CanvasRenderingContext2D;
interface Block { h: number; draw: (c: Ctx, y: number) => void; /** Section heading repeated if the section continues on the next image. */ section?: string; heading?: boolean }

const cache = new Map<string, Promise<HTMLImageElement | null>>();
export function loadIcon(id: string): Promise<HTMLImageElement | null> {
  const src = getItem(id).image;
  if (!src) return Promise.resolve(null);
  if (!cache.has(id)) {
    cache.set(id, new Promise((done) => {
      const img = new Image();
      img.onload = () => done(img);
      img.onerror = () => { cache.delete(id); done(null); };
      img.src = `/${src}`;
    }));
  }
  return cache.get(id)!;
}

export function hexPath(c: Pick<Ctx, 'beginPath' | 'moveTo' | 'lineTo' | 'closePath'>, x: number, y: number, r: number) {
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI / 3) * i - Math.PI / 2;
    c[i ? 'lineTo' : 'moveTo'](x + r * Math.cos(a), y + r * Math.sin(a));
  }
  c.closePath();
}

export async function renderImages(m: ShareModel, o: ImageOptions): Promise<HTMLCanvasElement[]> {
  const p = PALETTES[o.theme];
  await Promise.all([400, 500, 600, 700].map((w) => document.fonts.load(`${w} 16px "Rubik Variable"`).catch(() => [])));
  const ids = new Set([...m.wants.map((w) => w.item), ...m.direct.map((l) => l.item), ...m.raw.map((l) => l.item), ...m.sections.flatMap((s) => s.rows.map((r) => r.item)), ...Object.keys(m.currencies).map((c) => CURRENCY[c as CurrencyId].item), 'ticket']);
  const icons = new Map<string, HTMLImageElement | null>();
  await Promise.all([...ids].map(async (id) => { icons.set(id, await loadIcon(id)); }));
  const sources = o.sources ? await loadAcquisition() : null;

  const probe = document.createElement('canvas').getContext('2d')!;
  const font = (size: number, weight = 400) => `${weight} ${size}px ${FONT}`;
  const wrap = (text: string, size: number, weight: number, width: number): string[] => {
    probe.font = font(size, weight);
    const lines: string[] = [];
    for (const para of text.split('\n')) {
      let cur = '';
      for (let word of para.split(/\s+/)) {
        while (probe.measureText(word).width > width) { // a single word wider than the column
          let n = word.length;
          while (n > 1 && probe.measureText(word.slice(0, n)).width > width) n--;
          if (cur) { lines.push(cur); cur = ''; }
          lines.push(word.slice(0, n));
          word = word.slice(n);
        }
        const next = cur ? `${cur} ${word}` : word;
        if (probe.measureText(next).width > width) { lines.push(cur); cur = word; } else cur = next;
      }
      lines.push(cur);
    }
    return lines;
  };
  const text = (c: Ctx, t: string, x: number, y: number, size: number, weight: number, color: string, align: CanvasTextAlign = 'left') => {
    c.font = font(size, weight); c.fillStyle = color; c.textAlign = align; c.textBaseline = 'alphabetic'; c.fillText(t, x, y);
  };
  const icon = (c: Ctx, id: string, x: number, y: number, size: number) => {
    const img = icons.get(id);
    if (img) {
      const k = Math.min(size / img.naturalWidth, size / img.naturalHeight);
      const w = img.naturalWidth * k;
      const h = img.naturalHeight * k;
      c.drawImage(img, x + (size - w) / 2, y + (size - h) / 2, w, h);
    } else { // missing art: a labelled cell instead of a gap
      hexPath(c, x + size / 2, y + size / 2, size / 2); c.fillStyle = p.line; c.fill();
      text(c, getItem(id).name[0] ?? '?', x + size / 2, y + size / 2 + size * 0.16, size * 0.45, 700, p.text, 'center');
    }
  };
  const bar = (c: Ctx, x: number, y: number, w: number, h: number, value: number) => {
    c.fillStyle = p.line; c.beginPath(); c.roundRect(x, y, w, h, h / 2); c.fill();
    if (value > 0) { c.fillStyle = value >= 100 ? p.good : p.part; c.beginPath(); c.roundRect(x, y, Math.max(h, (w * value) / 100), h, h / 2); c.fill(); }
  };

  const blocks: Block[] = [];
  const gap = (h: number): Block => ({ h, draw: () => {} });
  const heading = (t: string, side = ''): Block => ({
    h: 46, heading: true, section: t,
    draw: (c, y) => { text(c, t, PAD, y + 32, 17, 700, p.accent); if (side) text(c, side, WIDTH - PAD, y + 32, 14, 500, p.dim, 'right'); },
  });
  const inner = WIDTH - PAD * 2;
  interface R { item: string; right: string; sub?: string; value?: number; check?: boolean; partial?: boolean; dim?: boolean; right2?: string }
  const row = (r: R, section: string): Block => {
    probe.font = font(18, 600);
    const rw = Math.max(probe.measureText(r.right).width, (probe.font = font(13, 400), probe.measureText(r.right2 ?? '').width));
    const x = PAD + (r.check === undefined ? 12 : 48);
    const nameW = inner - (x - PAD) - 46 - rw - 28;
    const name = wrap(getItem(r.item).name, 17, 500, nameW);
    const sub = r.sub ? wrap(r.sub, 13, 400, nameW) : [];
    const textH = name.length * 21 + sub.length * 17;
    const h = Math.max(48, textH + 18) + (r.value !== undefined ? 10 : 0);
    return {
      h: h + 6, section,
      draw: (c, y) => {
        c.fillStyle = p.card; c.beginPath(); c.roundRect(PAD, y, inner, h, 9); c.fill();
        const mid = y + (h - (r.value !== undefined ? 10 : 0)) / 2;
        if (r.check !== undefined) {
          hexPath(c, PAD + 26, mid, 13);
          c.lineWidth = 2; c.strokeStyle = r.check ? p.good : r.partial ? p.part : p.dim;
          if (r.check) { c.fillStyle = p.good; c.fill(); }
          c.stroke();
          if (r.check) { c.beginPath(); c.moveTo(PAD + 20, mid); c.lineTo(PAD + 24.5, mid + 4.5); c.lineTo(PAD + 32, mid - 4.5); c.strokeStyle = p.card; c.lineWidth = 2.6; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }
          else if (r.partial) { c.beginPath(); c.moveTo(PAD + 21, mid); c.lineTo(PAD + 31, mid); c.lineWidth = 2.6; c.lineCap = 'round'; c.stroke(); }
        }
        icon(c, r.item, x, mid - 18, 36);
        let ty = mid - textH / 2 + 16;
        for (const l of name) { text(c, l, x + 46, ty, 17, 500, r.dim ? p.dim : p.text); ty += 21; }
        for (const l of sub) { text(c, l, x + 46, ty - 2, 13, 400, p.dim); ty += 17; }
        text(c, r.right, WIDTH - PAD - 14, mid + (r.right2 ? -1 : 6), 18, 600, r.check ? p.good : p.text, 'right');
        if (r.right2) text(c, r.right2, WIDTH - PAD - 14, mid + 17, 13, 400, p.dim, 'right');
        if (r.value !== undefined) bar(c, x, y + h - 13, inner - (x - PAD) - 14, 5, r.value);
      },
    };
  };
  /** Two items per line for the compact layout. */
  const pair = (a: R, b: R | undefined, section: string): Block => {
    const w = (inner - 8) / 2;
    const cells = [a, b].filter((r): r is R => !!r).map((r) => { probe.font = font(16, 600); const rw = probe.measureText(r.right).width; return { r, lines: wrap(getItem(r.item).name, 14, 500, w - 50 - rw - 22) }; });
    const h = Math.max(44, ...cells.map((x) => x.lines.length * 17 + 14));
    return {
      h: h + 6, section,
      draw: (c, y) => cells.forEach(({ r, lines }, i) => {
        const x = PAD + i * (w + 8);
        c.fillStyle = p.card; c.beginPath(); c.roundRect(x, y, w, h, 8); c.fill();
        icon(c, r.item, x + 8, y + h / 2 - 16, 32);
        lines.forEach((l, k) => text(c, l, x + 48, y + h / 2 - lines.length * 8.5 + 13 + k * 17, 14, 500, p.text));
        text(c, r.right, x + w - 10, y + h / 2 + 6, 16, 600, p.text, 'right');
      }),
    };
  };
  const list = (rows: R[], title: string, side = '') => {
    if (!rows.length) return;
    blocks.push(heading(title, side));
    if (o.layout === 'compact') for (let i = 0; i < rows.length; i += 2) blocks.push(pair(rows[i], rows[i + 1], title));
    else rows.forEach((r) => blocks.push(row(r, title)));
    blocks.push(gap(8));
  };

  // Header
  const title = o.title.trim() || (o.itemName ? (o.quantity || m.wants.length > 1 ? m.title : getItem(m.wants[0]?.item).name) : o.quantity && m.wants.length === 1 ? `×${full(m.wants[0].qty)}` : '');
  const single = m.wants.length === 1;
  const small = o.layout === 'compact';
  const pic = o.itemImage && single ? (small ? 72 : 112) : 0;
  const titleLines = title ? wrap(title, small ? 28 : 34, 700, inner - (pic ? pic + 24 : 0) - (o.layout === 'progress' ? 130 : 0)) : [];
  const kind = { compact: 'Crafting requirements', detailed: 'Crafting requirements', checklist: 'Material checklist', shopping: 'Shopping list', tree: 'Crafting tree', progress: 'Crafting progress' }[o.layout];
  const lineH = small ? 33 : 40;
  const headH = Math.max(pic, 24 + titleLines.length * lineH, o.layout === 'progress' ? 116 : 0);
  blocks.push({
    h: PAD + headH + 14,
    draw: (c, y) => {
      const top = y + PAD;
      if (pic) icon(c, m.wants[0].item, PAD, top + (headH - pic) / 2, pic);
      const x = PAD + (pic ? pic + 24 : 0);
      let ty = top + (headH - 24 - titleLines.length * lineH) / 2 + 16;
      text(c, `Bee Swarm Simulator · ${kind}`, x, ty, 14, 500, p.dim);
      for (const l of titleLines) { ty += lineH; text(c, l, x, ty - 2, small ? 28 : 34, 700, p.text); }
      if (o.layout === 'progress') {
        const cx = WIDTH - PAD - 56;
        const cy = top + headH / 2;
        const v = m.progress.overall;
        c.save(); hexPath(c, cx, cy, 58); c.fillStyle = p.card; c.fill(); c.clip();
        c.fillStyle = v >= 100 ? p.good : p.part; c.globalAlpha = 0.9; c.fillRect(cx - 58, cy + 58 - 1.16 * v, 116, 1.16 * v); c.restore();
        hexPath(c, cx, cy, 58); c.strokeStyle = p.accent; c.lineWidth = 3; c.stroke();
        c.save(); c.lineWidth = 6; c.lineJoin = 'round'; c.strokeStyle = p.bg; c.font = font(25, 700); c.textAlign = 'center'; c.strokeText(pct(v), cx, cy + 9); c.restore();
        text(c, pct(v), cx, cy + 9, 25, 700, p.text, 'center');
      }
    },
  });
  if (m.wants.length > 1) {
    if (o.itemImage || o.itemName) list(m.wants.map((w) => ({ item: w.item, right: o.quantity ? `×${full(w.qty)}` : '' })), 'Goals');
  }
  if (o.layout === 'progress') {
    const stat = (label: string, v: number): Block => ({ h: 40, draw: (c, y) => { text(c, label, PAD, y + 16, 14, 500, p.dim); text(c, pct(v), WIDTH - PAD, y + 16, 15, 600, p.text, 'right'); if (o.bars) bar(c, PAD, y + 25, inner, 7, v); } });
    blocks.push(stat('Resources collected', m.progress.collected), stat('Crafting done', m.progress.crafted), { h: 30, draw: (c, y) => text(c, `${m.progress.done} of ${m.progress.total} checklist entries completed`, PAD, y + 16, 14, 500, p.text) });
  }
  const src = (id: string) => {
    if (!sources) return undefined;
    const buy = getItem(id).purchases[0];
    if (buy) return `${buy.shop}: ${full(buy.amount)} ${buy.amount === 1 ? CURRENCY[buy.currency].one : CURRENCY[buy.currency].label} ${buy.per === 1 ? 'each' : `for ${buy.per}`}`;
    const found = getItem(id).foundAt ?? sources[id]?.methods.find((x) => x.certainty !== 'outdated')?.text;
    return found && (found.length > 90 ? `${found.slice(0, 88).replace(/[\s,;(]+\S*$/, '')}…` : found);
  };
  if (o.direct) list(m.direct.map((l) => ({ item: l.item, right: full(l.required), sub: src(l.item) })), 'Direct ingredients');
  if (o.raw) list(m.raw.map((l) => ({ item: l.item, right: full(l.required), sub: src(l.item), ...(o.inventory && { right2: `${full(l.required - (m.missing.find((x) => x.item === l.item)?.missing ?? 0))} covered` }) })), 'Total raw materials', `${m.raw.length} ${m.raw.length === 1 ? 'material' : 'materials'}`);
  if (o.missing) {
    if (m.missing.length) list(m.missing.map((l) => ({ item: l.item, right: full(l.missing), sub: src(l.item), ...(o.inventory && { right2: `${full(l.owned)} of ${full(l.required)} owned` }), ...(o.bars && { value: percent(l.owned, l.required) }) })), 'Still missing', `${m.missing.length} ${m.missing.length === 1 ? 'material' : 'materials'}`);
    else blocks.push(heading('Still missing'), { h: 34, draw: (c, y) => text(c, 'Nothing. Everything is collected.', PAD, y + 18, 16, 500, p.good) });
  }
  if (o.checklist) for (const s of m.sections) list(s.rows.map((r) => ({ item: r.item, right: `${full(r.have)} / ${full(r.required)}`, check: r.done, partial: r.have > 0, sub: r.note, ...(o.bars && { value: percent(r.have, r.required) }) })), s.title, `${s.rows.filter((r) => r.done).length}/${s.rows.length} done`);
  if (o.tree) {
    blocks.push(heading('Crafting tree'));
    const walk = (n: TreeNode, guides: boolean[], last: boolean, root: boolean) => {
      const depth = guides.length;
      const x = PAD + depth * 24;
      const amount = `×${full(n.qty)}`;
      probe.font = font(16, 600);
      const lines = wrap(getItem(n.item).name, 16, root ? 700 : 500, WIDTH - PAD - x - 40 - probe.measureText(amount).width - 14);
      const h = Math.max(34, lines.length * 20 + 8);
      blocks.push({
        h, section: 'Crafting tree',
        draw: (c, y) => {
          c.strokeStyle = p.line; c.lineWidth = 2; c.lineCap = 'butt';
          guides.forEach((g, i) => { const gx = PAD + i * 24 + 13; const own = i === depth - 1; if (own || g) { c.beginPath(); c.moveTo(gx, y); c.lineTo(gx, own && last ? y + h / 2 : y + h); c.stroke(); } if (own) { c.beginPath(); c.moveTo(gx, y + h / 2); c.lineTo(gx + 10, y + h / 2); c.stroke(); } });
          icon(c, n.item, x, y + h / 2 - 14, 28);
          lines.forEach((l, i) => text(c, l, x + 38, y + h / 2 - lines.length * 10 + 15 + i * 20, 16, root ? 700 : 500, n.recipe && !n.direct ? p.text : p.dim));
          text(c, amount, WIDTH - PAD, y + h / 2 + 6, 16, 600, p.text, 'right');
        },
      });
      n.children.forEach((ch, i) => walk(ch, [...guides, i < n.children.length - 1], i === n.children.length - 1, false));
    };
    m.trees.forEach((t) => { walk(t, [], true, true); blocks.push(gap(8)); });
  }
  const facts: [string, string, string?][] = [];
  if (o.time && m.hasBlender) { if (m.time.direct) facts.push(['Direct crafting time', duration(m.time.direct)]); facts.push(['Total Blender time', duration(m.time.total)]); }
  if (o.tickets && m.hasBlender) facts.push(['Tickets to finish instantly', full(m.time.tickets), 'ticket']);
  if (o.honey) for (const [c, q] of Object.entries(m.currencies) as [CurrencyId, bigint][]) if (q > 0n) facts.push([`${CURRENCY[c].one} cost${m.minimum.includes(c) ? ' (at least)' : ''}`, full(q), CURRENCY[c].item]);
  if (facts.length) {
    blocks.push({ h: 14, draw: (c, y) => { c.fillStyle = p.line; c.fillRect(PAD, y + 4, inner, 1); } });
    for (const [k, v, ic] of facts) blocks.push({ h: 30, draw: (c, y) => { if (ic) icon(c, ic, PAD, y + 3, 22); text(c, k, PAD + (ic ? 30 : 0), y + 20, 15, 500, p.dim); text(c, v, WIDTH - PAD, y + 20, 16, 600, p.text, 'right'); } });
  }
  if (o.notes.trim()) {
    blocks.push(heading('Notes'));
    for (const l of wrap(o.notes.trim(), 15, 400, inner)) blocks.push({ h: 21, section: 'Notes', draw: (c, y) => text(c, l, PAD, y + 15, 15, 400, p.text) });
  }

  // Split into pages, never leaving a heading alone at the bottom.
  const credit = wrap(CREDIT, 11, 400, inner);
  const footH = 22 + credit.length * 15 + (o.brand ? 22 : 0) + 14;
  const room = MAX_HEIGHT - footH;
  const pages: Block[][] = [[]];
  let used = 0;
  blocks.forEach((b, i) => {
    const need = b.heading ? b.h + (blocks[i + 1]?.h ?? 0) : b.h;
    if (used + need > room && pages.at(-1)!.length) {
      const cont: Block = { h: 54, draw: (c, y) => text(c, title || m.title, PAD, y + 38, 20, 700, p.text) };
      const again = b.section && !b.heading ? [{ ...heading(`${b.section} (continued)`), section: b.section }] : [];
      pages.push([cont, ...again]);
      used = cont.h + again.reduce((s, x) => s + x.h, 0);
    }
    pages.at(-1)!.push(b);
    used += b.h;
  });

  return pages.map((page, n) => {
    const height = Math.ceil(page.reduce((s, b) => s + b.h, 0) + footH);
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH * SCALE;
    canvas.height = height * SCALE;
    const c = canvas.getContext('2d')!;
    c.scale(SCALE, SCALE);
    c.imageSmoothingQuality = 'high';
    if (!o.transparent) {
      c.fillStyle = p.bg; c.fillRect(0, 0, WIDTH, height);
      // Honeycomb fades in from the top right corner, behind the title only.
      c.strokeStyle = p.comb; c.lineWidth = 3;
      for (let gy = 0; gy < 5; gy++) for (let gx = 0; gx < 6 - gy; gx++) { hexPath(c, WIDTH - gx * 52 - (gy % 2) * 26, gy * 45, 27); c.stroke(); }
    }
    let y = 0;
    for (const b of page) { b.draw(c, y); y += b.h; }
    y += 12;
    c.fillStyle = p.line; c.fillRect(PAD, y, inner, 1);
    y += 20;
    if (o.brand) { text(c, 'HiveLens', PAD, y, 13, 600, p.accent); if (pages.length > 1) text(c, `Image ${n + 1} of ${pages.length}`, WIDTH - PAD, y, 13, 500, p.dim, 'right'); y += 20; } else if (pages.length > 1) text(c, `${n + 1}/${pages.length}`, WIDTH - PAD, y, 11, 500, p.dim, 'right');
    for (const l of credit) { text(c, l, PAD, y, 11, 400, p.dim); y += 15; }
    return canvas;
  });
}
export const toPng = (canvas: HTMLCanvasElement) => new Promise<Blob>((ok, no) => canvas.toBlob((b) => (b ? ok(b) : no(new Error('The image could not be created.'))), 'image/png'));
