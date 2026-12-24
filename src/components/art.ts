/** The bee and its lens as SVG text. Shared by the pages and by scripts/build-icons.mjs. The bee is drawn after the game's Basic Bee. */
const wing = (cls: string, top: string, side: string, edge: string) => `<g class="${cls}"><path d="${side}" fill="#6f9fb6" fill-opacity=".85"/><path d="${top}" fill="#b5d9e8" fill-opacity=".72"/><path d="${edge}" fill="none" stroke="#e4f5fc" stroke-opacity=".7" stroke-width="1.6"/></g>`;
/** Drawn in a space of 400 by 290. */
export const BEE = `<g class="bee">
${wing('wing far', 'M297 103 314 96 389 120 327 137 326 108Z', 'M327 137 389 120V127L327 146Z', 'M314 96 389 120 327 137')}
<path d="M124 95 224 76 326 108 217 138Z" fill="#30465a"/>
<path d="M124 95 217 138 225 268 136 206Z" fill="#17232f"/>
<path d="M217 138 326 108 322 226 225 268Z" fill="#213445"/>
<path d="M148 106 250 84 291 97 183 122.500Z" fill="#ffe04d"/>
<path d="M148 106 183 122.500 193 246 158 221.500Z" fill="#e9b91f"/>
<path d="M217 138 326 108M217 138 225 268" fill="none" stroke="#456079" stroke-opacity=".55" stroke-width="1.500"/>
<g class="face"><g class="eyes"><path d="M255 164V192M298.500 151V178" stroke="#fff" stroke-width="16" stroke-linecap="round"/><path d="M243 171l5-1.500v7l-5 1.500zM286.500 158l5-1.500v7l-5 1.500z" fill="#213445"/></g><path d="M261 212 277 224 293 201" fill="none" stroke="#fff" stroke-width="9.500" stroke-linecap="round" stroke-linejoin="round"/></g>
${wing('wing near', 'M12 171 138 140 207 178 68 225Z', 'M12 171 68 225 207 178V187L68 234 13 180Z', 'M12 171 138 140 207 178M12 171 68 225 207 178')}
</g>`;
const hex = (cx: number, cy: number, r: number) => `M${[0, 1, 2, 3, 4, 5].map((i) => { const a = (Math.PI / 3) * i - Math.PI / 2; return `${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`; }).join(' ')}Z`;
/** The hexagon lens in a space of 512 by 512. */
export const LENS = `<path d="M366 366 446 446" stroke="#b97a00" stroke-width="60" stroke-linecap="round"/><path d="M364 360 442 438" stroke="#ffbf1f" stroke-width="50" stroke-linecap="round"/><path d="M372 352 434 414" stroke="#ffe07a" stroke-width="9" stroke-linecap="round"/>
<path d="${hex(236, 240, 186)}" fill="#0f151d" stroke="#b97a00" stroke-width="40" stroke-linejoin="round"/><path d="${hex(236, 232, 186)}" fill="#4c86a6" stroke="#ffc21f" stroke-width="36" stroke-linejoin="round"/><path d="${hex(236, 232, 201)}" fill="none" stroke="#ffe07a" stroke-width="4" stroke-linejoin="round"/><path d="M96 262V160L180 112Z" fill="#fff" fill-opacity=".16"/>`;
export const beeAt = (x: number, y: number, k: number) => `<g transform="translate(${x} ${y}) scale(${k})">${BEE}</g>`;
/** The app icon without its background. */
export const MARK = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${LENS}${beeAt(-8, 50, 1.2)}</svg>`;
const cells = () => { let d = ''; const r = 62; for (let q = 0; q < 6; q++) for (let p = 0; p < 6; p++) d += hex(p * r * 1.732 + (q % 2) * r * 0.866, q * r * 1.5, r); return d; };
const tile = (inside: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#263243"/><stop offset="1" stop-color="#10161f"/></linearGradient><clipPath id="c"><rect width="512" height="512" rx="112"/></clipPath></defs><g clip-path="url(#c)"><rect width="512" height="512" fill="url(#g)"/><path d="${cells()}" fill="none" stroke="#fff" stroke-opacity=".045" stroke-width="5"/>${inside}</g></svg>`;
export const ICON = tile(`<g transform="translate(20 22) scale(.94)">${LENS}${beeAt(-8, 50, 1.2)}</g>`);
/** For 16 to 32 pixels: no wings and a larger bee, so the face can still be seen. */
export const SMALL = tile(`<path d="M380 380 452 452" stroke="#ffbf1f" stroke-width="76" stroke-linecap="round"/><path d="${hex(240, 240, 196)}" fill="#ffe9a8" stroke="#ffc21f" stroke-width="54" stroke-linejoin="round"/><g transform="translate(-101 -7) scale(1.52 1.45)">${BEE.replace(/<g class="wing[\s\S]*?<\/g>/g, '')}</g>`);
