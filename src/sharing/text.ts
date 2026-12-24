import type { CurrencyId } from '../types';
import type { Line, TreeNode } from '../calculator/engine';
import { CURRENCY, getItem } from '../data';
import { duration, full } from '../utils/format';
import { label, nameFor, type ShareModel } from './model';

export type TextStyle = 'emoji' | 'plain' | 'discord';
export type TextPart = 'direct' | 'raw' | 'missing' | 'tree' | 'checklist' | 'costs' | 'time';
export const DISCORD_LIMIT = 2000;
const HEAD: Record<TextPart, [string, string]> = {
  direct: ['📦', 'Crafting Requirements'], raw: ['🌱', 'Total Raw Materials'], missing: ['🔎', 'Still Missing'], tree: ['🌳', 'Crafting Tree'],
  checklist: ['📋', 'Material Checklist'], costs: ['💰', 'Costs'], time: ['⏱', 'Crafting Time'],
};

/** Stops item names from being read as Markdown. */
const esc = (t: string, style: TextStyle) => (style === 'discord' ? t.replace(/([*_~`|\\>])/g, '\\$1') : t);

export function treeLines(node: TreeNode, prefix = '', last = true, root = true): string[] {
  const tag = node.direct ? ' (obtain directly)' : '';
  const line = root ? `${getItem(node.item).name} ×${full(node.qty)}` : `${prefix}${last ? '└── ' : '├── '}${getItem(node.item).name} ×${full(node.qty)}${tag}`;
  const next = root ? '' : `${prefix}${last ? '    ' : '│   '}`;
  return [line, ...node.children.flatMap((c, i) => treeLines(c, next, i === node.children.length - 1, false))];
}
export const costText = (c: ShareModel['currencies'], min: CurrencyId[]) => (Object.entries(c) as [CurrencyId, bigint][]).filter(([, q]) => q > 0n).map(([k, q]) => `${min.includes(k) ? 'at least ' : ''}${full(q)} ${q === 1n ? CURRENCY[k].one : CURRENCY[k].label}`);

export function shareText(m: ShareModel, parts: TextPart[], style: TextStyle): string {
  const bullet = style === 'discord' ? '> ' : style === 'plain' ? '- ' : '• ';
  const bold = (t: string) => (style === 'discord' ? `**${t}**` : t);
  const head = (p: TextPart, text = HEAD[p][1]) => bold(style === 'plain' ? text : `${HEAD[p][0]} ${text}`);
  const rows = (l: Line[], key: 'required' | 'missing') => l.map((x) => `${bullet}${full(x[key])}× ${esc(nameFor(getItem(x.item), x[key]), style)}`);
  const blocks: string[] = [];
  const goals = m.wants.length > 1 ? [bold(esc(m.title, style)), ...m.wants.map((w) => `${bullet}${label(w)}`)] : [bold(esc(m.title, style))];
  blocks.push([style === 'plain' ? 'Bee Swarm Simulator crafting plan' : bold('🐝 Bee Swarm Simulator'), ...goals].join('\n'));
  for (const p of parts) {
    if (p === 'direct' && m.direct.length) blocks.push([head(p), ...rows(m.direct, 'required')].join('\n'));
    if (p === 'raw' && m.raw.length) blocks.push([head(p), ...rows(m.raw, 'required')].join('\n'));
    if (p === 'missing') blocks.push([head(p), ...(m.missing.length ? rows(m.missing, 'missing') : [`${bullet}Nothing. Everything is collected.`])].join('\n'));
    if (p === 'tree' && m.trees.length) {
      const body = m.trees.flatMap((t) => treeLines(t)).join('\n');
      blocks.push(`${head(p)}\n${style === 'discord' ? `\`\`\`\n${body}\n\`\`\`` : body}`);
    }
    if (p === 'checklist') {
      const mark = (have: number, req: number) => (style === 'plain' ? (have >= req ? '[x]' : have ? '[~]' : '[ ]') : have >= req ? '✅' : have ? '🟨' : '⬜');
      for (const s of m.sections) blocks.push([head(p, s.title), ...s.rows.map((r) => `${style === 'discord' ? '> ' : ''}${mark(r.have, r.required)} ${esc(getItem(r.item).name, style)}  ${full(r.have)} / ${full(r.required)}`)].join('\n'));
      blocks.push(`Completed entries: ${m.progress.done}/${m.progress.total}`);
    }
    if (p === 'costs') { const c = costText(m.currencies, m.minimum); if (c.length) blocks.push([head(p), ...c.map((x) => bullet + x)].join('\n')); }
    if (p === 'time' && m.hasBlender) {
      const line = (t: string, v: string) => (style === 'discord' ? `**${t}:** ${v}` : `${t}: ${v}`);
      blocks.push([...(m.time.direct ? [line(`${style === 'plain' ? '' : '⏱ '}Direct Crafting Time`, duration(m.time.direct))] : []), line(`${style === 'plain' ? '' : '⏱ '}Total Blender Time`, duration(m.time.total)), line(`${style === 'plain' ? '' : '🎟 '}Tickets to finish instantly`, full(m.time.tickets))].join('\n'));
    }
  }
  if (style !== 'discord') blocks.push('Generated with HiveLens');
  return blocks.join('\n\n');
}

/** Cuts long text into messages Discord accepts, on line breaks, keeping code blocks closed. */
export function splitDiscord(text: string, limit = DISCORD_LIMIT): string[] {
  const out: string[] = [];
  let cur = '';
  let fenced = false;
  const room = limit - 8;
  const flush = () => { if (cur.trim()) out.push(fenced ? `${cur}\n\`\`\`` : cur); cur = fenced ? '```' : ''; };
  for (const whole of text.split('\n')) {
    const pieces = whole.length > room ? whole.match(new RegExp(`.{1,${room - 4}}`, 'gsu'))! : [whole];
    for (const line of pieces) {
      if (cur.length + line.length + 1 > room) flush();
      cur += (cur ? '\n' : '') + line;
      if (line.startsWith('```')) fenced = !fenced;
    }
  }
  flush();
  return out.map((m) => m.trim());
}
