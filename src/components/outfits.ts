/** What the bee wears on holidays. The date of the computer decides. */
import { BEE } from './art';

export type Outfit = 'christmas' | 'newyear' | 'patrick' | 'halloween';
/** First and last day as month * 100 + day. New Year runs over the end of the year. */
const DAYS: [Outfit, number, number][] = [['newyear', 1229, 1231], ['newyear', 101, 102], ['patrick', 310, 317], ['halloween', 1017, 1031], ['christmas', 1201, 1228]];
export const outfitOn = (d: Date): Outfit | null => { const n = (d.getMonth() + 1) * 100 + d.getDate(); return DAYS.find(([, a, b]) => n >= a && n <= b)?.[0] ?? null; };

const FACE = /<g class="face">[\s\S]*?<\/g><path[^>]*\/><\/g>/;
const NEAR = '<g class="wing near">';
/** `under` lies behind the face, `body` over it but behind the near wing, `hat` in front of everything. */
const wear = (p: { under?: string; body?: string; hat: string }) => BEE.replace('<g class="face">', `${p.under ?? ''}<g class="face">`).replace(NEAR, `${p.body ?? ''}${NEAR}`).replace(/<\/g>$/, `${p.hat}</g>`);
const leaf = (a: number) => `<path transform="rotate(${a})" d="M0 0C-17-7-17-25-7-25-3-25 0-22 0-19 0-22 3-25 7-25 17-25 17-7 0 0Z"/>`;
const clover = (x: number, y: number, k: number) => `<g transform="translate(${x} ${y}) scale(${k})"><path d="M0 0Q3 14 12 23" fill="none" stroke="#1d7a35" stroke-width="5" stroke-linecap="round"/><g fill="#5fdc6e" stroke="#1d7a35" stroke-width="2.500">${[0, 90, 180, 270].map((a) => leaf(a + 12)).join('')}</g></g>`;
const bits = (l: [number, number, number, string][]) => l.map(([x, y, a, c]) => `<rect x="-6" y="-4" width="13" height="8" rx="2" fill="${c}" transform="translate(${x} ${y}) rotate(${a})"/>`).join('');

const CHRISTMAS = () => wear({
  body: '<path d="M134 188 225 249 226 273 135 210Z" fill="#b01f2b"/><path d="M225 249 324 207 323 231 226 273Z" fill="#dc3340"/><path d="M247 240 263 233V257L247 264ZM287 223 303 216V239L287 246Z" fill="#fff"/><path d="M158 204 172 213 173 237 159 227Z" fill="#e8e8ee"/>',
  hat: '<path d="M150 88C156 34 194-2 238 1 286 4 318 36 326 66 306 50 292 48 288 56 292 68 295 78 296 90Z" fill="#dc3340"/><path d="M150 88C156 34 194-2 238 1 200 14 184 48 184 92Z" fill="#b01f2b"/><path d="M142 92C140 76 156 72 166 78 176 66 194 70 200 78 212 68 230 70 236 79 248 69 266 73 271 82 284 74 304 80 303 95 302 110 286 113 277 107 266 118 248 117 239 109 227 120 208 118 201 108 189 117 172 114 167 104 156 108 143 104 142 92Z" fill="#fff" stroke="#ccd6e2" stroke-width="3"/><circle cx="328" cy="70" r="18" fill="#fff" stroke="#ccd6e2" stroke-width="3"/>',
});
const NEWYEAR = () => wear({
  hat: `<path d="M168 96 232-4 284 92Q228 120 168 96Z" fill="#e8408f"/><path d="M168 96 232-4 206 107Q184 104 168 96Z" fill="#b92a70"/><path d="M185 69 201 45 263 53 273 71Q228 86 185 69ZM214 25 224 9 239 9 248 26Q232 33 214 25Z" fill="#ffd23f"/><path d="M166 96Q228 124 286 92" fill="none" stroke="#4fd2f0" stroke-width="10" stroke-linecap="round"/><circle cx="232" cy="-2" r="15" fill="#4fd2f0"/>${bits([[120, 60, 20, '#ffd23f'], [92, 104, -35, '#4fd2f0'], [142, 20, 60, '#e8408f'], [322, 34, -20, '#ffd23f'], [344, 78, 40, '#e8408f'], [292, 6, 15, '#7fd184'], [352, 176, -50, '#4fd2f0'], [346, 226, 25, '#ffd23f']])}`,
});
const PATRICK = () => wear({
  under: '<path d="M220 190C232 206 244 206 254 208 270 214 290 204 298 188 306 180 316 174 324 160L323 226C318 262 300 284 274 286 250 290 232 280 225 268Z" fill="#e0752a"/><path d="M240 226Q246 252 256 266M274 236V268M304 214Q304 240 294 256" fill="none" stroke="#b4541a" stroke-width="5" stroke-linecap="round"/>',
  hat: `<ellipse cx="224" cy="97" rx="98" ry="23" fill="#14692c"/><ellipse cx="224" cy="91" rx="98" ry="22" fill="#239a43"/><path d="M168 90 174 12Q224-6 274 12L280 90Q224 112 168 90Z" fill="#2bb04e"/><path d="M168 90 174 12Q186 6 198 4L200 101Q180 97 168 90Z" fill="#1b8238"/><ellipse cx="224" cy="12" rx="50" ry="12" fill="#48c968"/><path d="M170 64Q224 86 278 64L280 90Q224 112 168 90Z" fill="#14331d"/><path d="M208 71H242V102H208Z" fill="none" stroke="#ffd23f" stroke-width="8" stroke-linejoin="round"/>${clover(292, 48, 1.35)}`,
});
const HALLOWEEN = () => wear({
  hat: '<path d="M204 104C214 78 206 58 188 44L214 30C236 50 240 78 242 104Q222 114 204 104Z" fill="#4d8a34"/><path d="M204 104C214 78 206 58 188 44L198 39C220 58 222 84 220 109Q210 108 204 104Z" fill="#35661f"/><ellipse cx="201" cy="37" rx="15" ry="8" transform="rotate(-28 201 37)" fill="#7db558"/><path d="M240 92C256 56 300 52 318 72 304 100 270 110 240 92Z" fill="#62a843"/><path d="M244 91Q280 84 312 73" fill="none" stroke="#35661f" stroke-width="4"/><path d="M200 92C170 92 168 62 150 66 136 70 144 88 156 82" fill="none" stroke="#62a843" stroke-width="7" stroke-linecap="round"/>',
}).replace(FACE, '<g class="face"><path d="M238 131C230 170 234 222 246 260M272 122C274 165 276 210 272 249M304 113C312 150 312 200 302 236" fill="none" stroke="#b8540c" stroke-width="5"/><g fill="#ffe667" stroke="#7a3206" stroke-width="5" stroke-linejoin="round"><path d="M234 186 271 176 250 146ZM285 172 316 163 303 132Z"/><path d="M231 206 247 202 254 212 266 197 276 206 287 191 296 199 318 182C314 214 298 232 276 237 252 242 238 228 231 206Z"/></g></g>')
  .replaceAll('#30465a', '#ffa347').replaceAll('#17232f', '#b8540c').replaceAll('#213445', '#ee7d1f').replaceAll('#ffe04d', '#ffbe6b').replaceAll('#e9b91f', '#d2680f').replaceAll('#456079', '#8f3d06');

const ALL: Record<Outfit, () => string> = { christmas: CHRISTMAS, newyear: NEWYEAR, patrick: PATRICK, halloween: HALLOWEEN };
export const beeIn = (o: Outfit | null) => (o ? ALL[o]() : BEE);
