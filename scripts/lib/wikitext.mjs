// Small wikitext toolkit tuned to the templates used by the Bee Swarm Simulator Wiki.
import { readFileSync } from 'node:fs';

/** Splits on `sep` only where not nested inside {{ }} or [[ ]]. */
export function splitTop(s, sep) {
  const out = [];
  let depth = 0;
  let cur = '';
  for (let i = 0; i < s.length; i++) {
    const two = s.slice(i, i + 2);
    if (two === '{{' || two === '[[') { depth++; cur += two; i++; continue; }
    if (two === '}}' || two === ']]') { depth--; cur += two; i++; continue; }
    if (depth <= 0 && s.startsWith(sep, i)) { out.push(cur); cur = ''; i += sep.length - 1; continue; }
    cur += s[i];
  }
  out.push(cur);
  return out;
}

/** Every balanced {{Name|...}} call, outermost first, including nested ones. */
export function templates(text, name) {
  const out = [];
  const re = new RegExp(`\\{\\{\\s*${name}\\s*(?=[|}\\n])`, 'gi');
  for (let m; (m = re.exec(text)); ) {
    let depth = 0;
    let end = -1;
    for (let j = m.index; j < text.length - 1; j++) {
      const two = text.slice(j, j + 2);
      if (two === '{{') { depth++; j++; } else if (two === '}}') { depth--; j++; if (!depth) { end = j + 1; break; } }
    }
    if (end < 0) continue;
    const raw = text.slice(m.index, end);
    const parts = splitTop(raw.slice(2, -2), '|').slice(1);
    const args = {};
    let pos = 0;
    for (const p of parts) {
      const eq = splitTop(p, '=');
      if (eq.length > 1 && /^\s*[\w ]+\s*$/.test(eq[0])) args[eq[0].trim()] = eq.slice(1).join('=').trim();
      else args[++pos] = p.trim();
    }
    out.push({ raw, args, index: m.index, end });
  }
  return out;
}

const pluralData = {};
export function loadItemData(path = 'wiki-cache/modules.json') {
  const lua = JSON.parse(readFileSync(path))['Module:Item data'].text;
  for (const m of lua.matchAll(/^\s*\["([^"]+)"\]\s*=\s*\{([\s\S]*?)^\s*\},/gm)) {
    const g = (k) => m[2].match(new RegExp(`\\["${k}"\\]\\s*=\\s*['"]([^\\n]*?)['"],?\\s*$`, 'm'))?.[1]?.replace(/\\'/g, "'");
    pluralData[m[1]] = { plural: g('plural'), itemType: g('itemType'), link: g('customLink')?.replace('$1', m[1]), reusedID: g('reusedID') };
  }
  return pluralData;
}

export function clean(text) {
  return text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/\{\{\{!\}\}/g, '{|').replace(/\{\{!\}\}\}/g, '|}')
    .replace(/\{\{!\}\}/g, '|').replace(/\{\{=\}\}/g, '=')
    .replace(/&nbsp;/g, ' ').replace(/\u200e|\u200b/g, '');
}

const fmt = (n) => (/^[\d,]+$/.test(n) ? Number(n.replace(/,/g, '')).toLocaleString('en-US') : n);

/** Wikitext -> readable plain text. */
export function plain(text) {
  let t = clean(text).replace(/__[A-Z]+__/g, '').replace(/<ref[^>]*>[\s\S]*?<\/ref>|<ref[^>]*\/>/g, '').replace(/<math>[\s\S]*?<\/math>/g, '(see wiki for formula)');
  t = t.replace(/\[\[(?:File|Image):[^\[\]]*(?:\[\[[^\]]*\]\][^\[\]]*)*\]\]/gi, '');
  t = t.replace(/\[\[Category:[^\]]*\]\]/gi, '').replace(/\[\[[a-z]{2}(?:-[a-z]+)?:[^\]]*\]\]/g, '');
  t = t.replace(/\[\[([^\]|]*)\|([^\]]*)\]\]/g, '$2').replace(/\[\[:?([^\]]*)\]\]/g, '$1');
  t = t.replace(/\[https?:\/\/\S+ ([^\]]+)\]/g, '$1');
  for (let guard = 0; guard < 12 && /\{\{/.test(t); guard++) {
    t = t.replace(/\{\{([^{}]*)\}\}/g, (_, body) => {
      const p = body.split('|');
      const n = p[0].trim().toLowerCase();
      const pos = p.slice(1).filter((x) => !/^\s*\w+\s*=/.test(x)).map((x) => x.trim());
      if (n === 'hover' || n === 'texttip') return /^[\d,]+$/.test(pos[1] ?? '') ? pos[1] : pos[0] ?? '';
      if (n === 'color') return pos[1] || pos[0] || '';
      if (n === 'i' || n === 'ilink') return pos[0] || '';
      if (n === 'cost') {
        const single = pos[3] || /\|\s*4\s*=/.test(body);
        const name = pos[0] ?? '';
        const label = single || pos[1] === '1' ? name : pluralData[name]?.plural ?? name;
        return ` ${pos[1] ? `${fmt(pos[1])} ` : ''}${label}${pos[2] ? ` ${pos[2]}` : ''}`;
      }
      if (n.startsWith('#expr')) return '';
      if (n === 'quote') return pos[0] ?? body.match(/quote\s*=\s*([^|]*)/)?.[1] ?? '';
      if (/^robux$/.test(n)) return `${pos[0] ?? ''} Robux`;
      return '';
    });
  }
  return t.replace(/<br\s*\/?>/gi, '; ').replace(/<\/?[a-z][^>]*>/gi, '').replace(/'{2,}/g, '')
    .replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').replace(/\s+([,.;:!?)])/g, '$1').replace(/\(\s+/g, '(').replace(/(; ?)+$/, '').replace(/^(; ?)+/, '').trim();
}

/** Reads {{Cost|Item|amount}} calls into [{name, qty, extra}]. */
export function costs(text) {
  const t = clean(text);
  return templates(t, 'Cost').map(({ args, raw }) => {
    let q = args[2] ?? '';
    const h = templates(q, 'Hover')[0];
    if (h) q = h.args[2] ?? h.args[1];
    q = q.replace(/,/g, '').trim();
    return { name: args[1], qty: /^\d+$/.test(q) ? Number(q) : null, extra: args[3] ?? '', raw };
  });
}

/** Parses every {| |} table into {rows: [[cell, ...]], header: [cell, ...]}. */
export function tables(text) {
  const t = clean(text);
  const out = [];
  for (let i = t.indexOf('{|'); i >= 0; i = t.indexOf('{|', i + 2)) {
    const end = t.indexOf('\n|}', i);
    const body = t.slice(i, end < 0 ? undefined : end);
    const rows = [];
    let header = null;
    for (const chunk of body.split(/\n\s*\|-[^\n]*/)) {
      const cells = [];
      let isHead = false;
      const lines = chunk.split('\n');
      for (const [ln, line] of lines.entries()) {
        if (ln === 0 && /^\s*\{\|/.test(line)) continue;
        if (/^\s*\|\+/.test(line)) continue;
        if (/^\s*!/.test(line)) {
          isHead = true;
          for (const c of line.replace(/^\s*!/, '').split('!!')) cells.push(stripAttr(c));
        } else if (/^\s*\|/.test(line) && !inside(cells)) {
          for (const c of splitTop(line.replace(/^\s*\|/, ''), '||')) cells.push(stripAttr(c));
        } else if (cells.length) cells[cells.length - 1] += `\n${line}`;
      }
      if (!cells.length) continue;
      if (isHead && (!header || (header.length === 1 && !rows.length))) header = cells; else rows.push(cells);
    }
    out.push({ header: header ?? [], rows, index: i });
  }
  return out;
}
const inside = (cells) => {
  const c = cells.at(-1) ?? '';
  return (c.match(/\{\{/g) ?? []).length > (c.match(/\}\}/g) ?? []).length;
};
function stripAttr(c) {
  const p = splitTop(c, '|');
  return p.length > 1 && /^\s*[\w-]+\s*=/.test(p[0]) ? p.slice(1).join('|') : c;
}

/** Item named in a table cell (last [[link]] or {{Color}}/{{Cost}}). */
export function cellItem(cell) {
  const t = clean(cell).replace(/\[\[(?:File|Image):[^\]]*\]\]/gi, '');
  const c = t.match(/\{\{(?:Color|Cost)\|([^}|]+)/i);
  if (c) return c[1].trim();
  const l = t.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/);
  return l ? (l[2] && l[1].includes('#') ? l[2] : l[1]).trim() : plain(t);
}
export const cellImage = (cell) => clean(cell).match(/\[\[(?:File|Image):([^\]|]+)/i)?.[1]?.trim();

/** {title: body} of every section; keys keep document order. */
export function sections(text) {
  const out = [];
  const re = /^(={2,6})\s*(.+?)\s*\1\s*$/gm;
  let last = { level: 1, title: '', start: 0 };
  for (let m; (m = re.exec(text)); ) {
    out.push({ ...last, body: text.slice(last.start, m.index) });
    last = { level: m[1].length, title: plain(m[2]), start: m.index + m[0].length };
  }
  out.push({ ...last, body: text.slice(last.start) });
  return out;
}
