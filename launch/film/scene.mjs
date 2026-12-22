// Talli's icon as a wide, moving scene. The tally, the hills and the peaks in the middle are the icon's own paths and
// colours, read out of tools/icon.mjs; this file only carries the land on to both sides and moves the light.
import { icon, V, X, W, TOP, BOT, SLASH } from '/tools/icon.mjs';

const clamp = (t, a = 0, b = 1) => Math.max(a, Math.min(b, t));
export const smooth = (t) => { t = clamp(t); return t * t * (3 - 2 * t); };
export const span = (t, a, b) => clamp((t - a) / (b - a));
export const lerp = (a, b, k) => a + (b - a) * k;
const paths = (layer) => [...icon(V.dawn, { only: [layer] }).split('</defs>')[1].matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
const FAR = paths('far'), HILLS = paths('ground');

// The land past the icon's edges. Each piece starts or ends on the icon's own line and overlaps it, so there is no seam.
const FAR_MORE = [   // low by the tally, so the light on the horizon shows, then up to bigger mountains at the frame's edges
  'M-1300 470L-1214 398C-1206 390 -1196 390 -1188 398L-1066 520L-1010 492L-958 508L-862 424C-855 417 -846 417 -839 424L-706 574L-640 548L-590 566L-486 648L-420 634L-352 668L-262 690L-196 664L-140 646L-88 662L-20 650L66 594V1044H-1300Z',
  'M922 494L1044 640L1092 678L1168 660L1232 684L1330 698L1404 668L1462 626L1504 640L1606 544C1612 537 1621 537 1627 544L1712 632L1760 604L1892 452C1900 444 1910 444 1918 452L2040 566L2110 528L2300 640V1044H922Z',
];
const LIT_MORE = [
  ['M-1214 398C-1206 390 -1196 390 -1188 398L-1066 520L-1020 590H-1130L-1160 496Z', .4],
  ['M-862 424C-855 417 -846 417 -839 424L-706 574L-664 634H-778L-806 530Z', .6],
  ['M1606 544C1612 537 1621 537 1627 544L1610 606L1578 668H1470L1504 640Z', .65],
  ['M1892 452C1900 444 1910 444 1918 452L1894 560L1852 660H1716L1760 604Z', .5],
];
const HILL_MORE = [
  'M-1300 792C-1160 742 -1000 742 -860 772S-600 846 -440 838S-120 814 0 778L30 800V1500H-1300Z',
  'M994 800L1024 752C1104 762 1210 818 1350 812S1620 736 1780 746S2060 806 2300 780V1500H994Z',
];
const GROUND_MORE = [
  'M-1300 880C-1160 836 -1020 842 -880 880S-620 962 -460 958S-120 922.8 0 878L30 900V1500H-1300Z',
  'M994 900L1024 836C1124 802 1240 806 1360 840S1620 926 1780 910S2080 846 2300 872V1500H994Z',
];

// Before the first light: the night icon's darkest blues, with no sun on the horizon yet.
// Each sky also gets one pink step between its blue and its gold: at this width the straight mix of the two reads as khaki.
const pink = (v, at, c) => ({ ...v, sky: [...v.sky.slice(0, 3), [at, c], ...v.sky.slice(3)] });
const N = pink(V.night, .61, '#7D5A86'), D = pink(V.dawn, .605, '#F2CEDB');
const DEEP = { ...N, sky: [[0, '#030B1C'], [.36, '#081A3A'], [.56, '#0F2A58'], [.61, '#14306A'], [.67, '#1A3769'], [.75, '#2A3F78']], glow: N.glow.map(([o, c]) => [o, c, 0]),
  far: [[0, '#0A1F44'], [.6, '#0C2450'], [1, '#16305F']], lit: N.lit.map(([o, c]) => [o, c, 0]), hill: [[0, '#081A3A'], [1, '#051330']], ground: [[0, '#051330'], [1, '#030B1C']] };
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mixc = (a, b, k) => { a = hex(a); b = hex(b); return '#' + a.map((v, i) => Math.round(lerp(v, b[i], k)).toString(16).padStart(2, '0')).join(''); };
const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map((n) => [n, Array.isArray(a[n]) && Array.isArray(a[n][0]) ? a[n].map((s, i) => [lerp(s[0], b[n][i][0], k), mixc(s[1], b[n][i][1], k), lerp(s[2] ?? 1, b[n][i][2] ?? 1, k)])
  : Array.isArray(a[n]) ? a[n].map((v, i) => lerp(v, b[n][i], k)) : typeof a[n] === 'number' ? lerp(a[n], b[n], k) : mixc(a[n], b[n], k)]));
/** 0 is deep night, 0.4 the night icon, 1 the dawn icon. */
export const light = (k) => (k < .4 ? mix(DEEP, N, k / .4) : mix(N, D, (k - .4) / .6));

const seed = (n) => { const v = Math.sin(n * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const STARS = Array.from({ length: 230 }, (_, i) => ({ x: -1250 + 3500 * seed(i), y: -60 + 600 * seed(i + 500) ** 1.25, r: .8 + 1.7 * seed(i + 900) ** 3, p: seed(i + 1300), n: 1 + Math.floor(3 * seed(i + 1700)) }));
// The North Shore's lights along the water, thickest by the shore.
const TOWN = [[-330, 210, 80], [-820, 170, 46], [1230, 190, 74], [1640, 150, 40]].flatMap(([c, wide, many], g) => Array.from({ length: many }, (_, i) => { const q = g * 300 + i, u = seed(q + 40) + seed(q + 60) + seed(q + 80) - 1.5; return { x: c + wide * u, y: 774 - 62 * seed(q + 77) ** 2.2 * (1 - Math.min(1, Math.abs(u))), r: 1.1 + 1.3 * seed(q + 99), p: seed(q + 140) }; }));
// Firs on the near hill, out at the sides: [x, foot, height].
const FIRS = [[-1010, 852, 74], [-972, 856, 52], [-930, 866, 92], [-884, 876, 60], [-610, 950, 58], [-566, 956, 84], [-526, 958, 50], [-300, 954, 66], [-262, 950, 44], [1262, 822, 46], [1300, 828, 70], [1344, 840, 50], [1560, 892, 88], [1606, 900, 60], [1650, 906, 76], [1900, 896, 64], [1946, 888, 90], [1990, 880, 56]];
const fir = ([x, y, h]) => [0, 1, 2, 3].map((i) => { const top = y - h + i * h * .2, w = h * (.13 + i * .065), foot = top + h * .34; return `M${x} ${top}L${x + w} ${foot}Q${x} ${foot - h * .05} ${x - w} ${foot}Z`; }).join('') + `M${x - h * .03} ${y - h * .2}h${h * .06}V${y + 14}h${-h * .06}Z`;
const CLOUDS = [[-250, 398, 190, 20, 1], [-360, 418, 130, 12, 1.2], [-610, 300, 210, 18, .7], [-520, 316, 110, 10, .9], [1250, 352, 220, 20, -1], [1370, 374, 130, 12, -1.2], [1610, 270, 170, 15, -.7], [1120, 446, 100, 9, -1.4]];

const stops = (a) => a.map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${op ?? 1}"/>`).join('');
const A = Math.atan2(SLASH[3] - SLASH[1], SLASH[2] - SLASH[0]), NX = Math.sin(A), NY = -Math.cos(A), MX = (SLASH[0] + SLASH[2]) / 2, MY = (SLASH[1] + SLASH[3]) / 2;
const on = (k) => [lerp(SLASH[0], SLASH[2], k), lerp(SLASH[1], SLASH[3], k)];

/**
 * One picture. s: { w, h (pixels), scale (pixels per icon unit), at: [x, y] (the icon point in the middle), k (light), p (palette, instead of k),
 * four: [0..1 x4], fifth: [from, to], tip (light at the stroke's head), gleam (0..1 along the gold, or null), sun (extra glow), push (camera, 0..1), phase (0..1, stars), night (stars and town, 0..1), clouds, drift, glowW, fall ('rain' or 'snow'), t (seconds, for what falls), behind (SVG set in the ground where the strokes stand) }
 */
export function scene(s) {
  const p = s.p ?? light(s.k), z = s.push ?? 0, vw = s.w / s.scale, vh = s.h / s.scale, x0 = s.at[0] - vw / 2, y0 = s.at[1] - vh / 2;
  const cam = (d) => { const f = 1 + z * d; return `transform="translate(${512 * (1 - f)} ${790 * (1 - f)}) scale(${f})"`; };   // nearer layers move more
  const full = `x="${x0 - 40}" y="${y0 - 40}" width="${vw + 80}" height="${vh + 80}"`;
  const bar = X.map((x, i) => { const r = s.four[i]; if (r <= .001) return ''; const y = lerp(836, TOP, r); return `<rect x="${x - W / 2}" y="${y}" width="${W}" height="${BOT - y}" rx="${W / 2}"/>`; }).join('');
  const [a, b] = s.fifth, [ax, ay] = on(a), [bx, by] = on(b), slash = `M${ax} ${ay}L${bx} ${by}`, sweep = b - a > .0005, wide = W * smooth((b - a) / .16), sun = s.sun ?? 0;
  const rise = (1 - clamp(s.rise ?? 1)) * 190;
  const o = [`<svg xmlns="http://www.w3.org/2000/svg" width="${s.w}" height="${s.h}" viewBox="${x0} ${y0} ${vw} ${vh}"><defs>
<linearGradient id="sky" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="0" y2="1024">${stops(p.sky)}</linearGradient>
<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${p.sun[0]} ${p.sun[1] + rise}) scale(${p.glowR[0] * (s.glowW ?? 1) * (1 + .1 * sun)} ${p.glowR[1] * (1 + .22 * sun)})">${stops(p.glow)}</radialGradient>
<linearGradient id="far" gradientUnits="userSpaceOnUse" x1="0" y1="500" x2="0" y2="820">${stops(p.far)}</linearGradient>
<linearGradient id="lit" x1="0" y1="0" x2="0" y2="1">${stops(p.lit)}</linearGradient>
<linearGradient id="ground" gradientUnits="userSpaceOnUse" x1="0" y1="776" x2="0" y2="1024">${stops(p.ground)}</linearGradient>
<linearGradient id="hill" gradientUnits="userSpaceOnUse" x1="0" y1="756" x2="0" y2="936">${stops(p.hill)}</linearGradient>
<linearGradient id="bar" gradientUnits="userSpaceOnUse" x1="0" y1="${TOP}" x2="0" y2="${BOT}">${stops(p.bar)}</linearGradient>
<linearGradient id="foot" gradientUnits="userSpaceOnUse" x1="0" y1="600" x2="0" y2="850">${stops([[0, p.foot, 0], [.45, p.foot, .06], [.75, p.foot, .2], [1, p.foot, .45]])}</linearGradient>
<linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="${SLASH[0]}" y1="${SLASH[1]}" x2="${SLASH[2]}" y2="${SLASH[3]}">${stops(p.gold)}</linearGradient>
<linearGradient id="edge" gradientUnits="userSpaceOnUse" x1="${MX - NX * W / 2}" y1="${MY - NY * W / 2}" x2="${MX + NX * W / 2}" y2="${MY + NY * W / 2}">${stops(p.edge)}</linearGradient>
<radialGradient id="tip"><stop offset="0" stop-color="#FFF6D6"/><stop offset=".25" stop-color="#FFE7A8" stop-opacity=".6"/><stop offset="1" stop-color="#FFC46B" stop-opacity="0"/></radialGradient>
<filter id="b1" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter><filter id="b2" filterUnits="userSpaceOnUse" x="0" y="100" width="1024" height="800"><feGaussianBlur stdDeviation="13"/></filter><filter id="b3" x="-20%" y="-150%" width="140%" height="400%"><feGaussianBlur stdDeviation="7 2.6"/></filter>
<clipPath id="cf">${bar}</clipPath></defs><rect ${full} fill="url(#sky)"/>`];
  const night = s.night ?? 0;
  if (night > .003) o.push(`<g fill="#EAF3FC" ${cam(.1)}>${STARS.map((t) => `<circle cx="${t.x.toFixed(1)}" cy="${t.y.toFixed(1)}" r="${t.r.toFixed(2)}" opacity="${(night * (.62 + .38 * Math.sin(6.2832 * (t.n * (s.phase ?? 0) + t.p))) * (1 - .8 * clamp((t.y - 200) / 380))).toFixed(3)}"/>`).join('')}</g>`);
  if (s.clouds > .003) o.push(`<g fill="#FFFFFF" opacity="${s.clouds}" filter="url(#b3)" ${cam(.2)}>${CLOUDS.map(([x, y, rx, ry, v]) => { const c = x + v * 40 * (s.drift ?? 0); return `<path d="M${c - rx} ${y}Q${c - rx * .3} ${y - ry * 1.9} ${c + rx * .1} ${y - ry}T${c + rx} ${y}Q${c} ${y + ry * .5} ${c - rx} ${y}Z"/>`; }).join('')}</g>`);
  // Screened, so gold over blue stays light and never goes grey or tan.
  o.push(`<rect ${full} fill="url(#glow)" opacity=".45"/><rect ${full} fill="url(#glow)" opacity=".55" style="mix-blend-mode:screen"/>`);
  o.push(`<g ${cam(.35)}><g fill="url(#far)">${[...FAR_MORE, FAR[0]].map((d) => `<path d="${d}"/>`).join('')}</g><g fill="url(#lit)">${FAR.slice(1).map((d) => `<path d="${d}"/>`).join('')}${LIT_MORE.map(([d, op]) => `<path d="${d}" opacity="${op}"/>`).join('')}</g>`);
  if (night > .003) o.push(`<g fill="#FFC98A">${TOWN.map((t) => `<circle cx="${t.x.toFixed(1)}" cy="${t.y.toFixed(1)}" r="${t.r.toFixed(2)}" opacity="${(night * (.45 + .5 * t.p)).toFixed(3)}"/>`).join('')}</g>`);
  o.push('</g>');
  if (bar) o.push(`<g ${cam(.7)}><g fill="${p.shade}" fill-opacity="${p.shadeA * .6}" filter="url(#b1)" transform="translate(0 18)">${bar}</g><g fill="url(#bar)">${bar}</g><g fill="url(#foot)">${bar}</g></g>`);
  if (s.behind) o.push(s.behind);
  o.push(`<g ${cam(.85)} fill="url(#hill)">${[...HILL_MORE, HILLS[0]].map((d) => `<path d="${d}"/>`).join('')}</g><g ${cam(1.15)} fill="url(#ground)">${[...GROUND_MORE, HILLS[1]].map((d) => `<path d="${d}"/>`).join('')}<path d="${FIRS.map(fir).join('')}"/><rect x="-1300" y="1000" width="3600" height="600"/></g>`);
  if (sweep) {
    o.push(`<g ${cam(.7)} fill="none" stroke-linecap="round">${bar ? `<g clip-path="url(#cf)"><path d="${slash}" stroke="${p.cast}" stroke-opacity="${p.castA}" stroke-width="${wide}" filter="url(#b2)" transform="translate(6 24)"/></g>` : ''}<path d="${slash}" stroke="url(#gold)" stroke-width="${wide}"/><path d="${slash}" stroke="url(#edge)" stroke-width="${wide}"/>`);
    if (s.gleam != null) { const [gx, gy] = on(s.gleam - .16), [hx, hy] = on(s.gleam + .16); o.push(`<linearGradient id="gl" gradientUnits="userSpaceOnUse" x1="${gx}" y1="${gy}" x2="${hx}" y2="${hy}">${stops([[0, '#FFE98F', 0], [.5, '#FFF1B0', .8], [1, '#FFE98F', 0]])}</linearGradient><path d="${slash}" stroke="url(#gl)" stroke-width="${wide}"/>`); }
    o.push('</g>');
    if (s.tip > .003) o.push(`<g ${cam(.7)}><circle cx="${bx}" cy="${by}" r="160" fill="url(#tip)" opacity="${s.tip}"/></g>`);
  }
  if (s.fall) {
    const wrap = (v, m) => ((v % m) + m) % m, rain = s.fall === 'rain', t = s.t ?? 0;
    o.push(`<g ${rain ? 'stroke="#EAF3FC" stroke-width="1.6" stroke-linecap="round"' : 'fill="#FFFFFF"'}>${Array.from({ length: rain ? 210 : 240 }, (_, i) => {
      const near = .4 + .6 * seed(i + 11), x = x0 - 60 + (vw + 120) * seed(i + 21), y = y0 - 60 + wrap((vh + 120) * seed(i + 31) + t * (rain ? 1500 : 150) * near, vh + 120);
      return rain ? `<path d="M${(x - (y - y0) * .16).toFixed(1)} ${y.toFixed(1)}l${(-7 * near).toFixed(1)} ${(44 * near).toFixed(1)}" opacity="${(.5 * near).toFixed(2)}"/>` : `<circle cx="${(x + 14 * Math.sin(t * 1.4 + i)).toFixed(1)}" cy="${y.toFixed(1)}" r="${(4.6 * near).toFixed(1)}" opacity="${(.95 * near).toFixed(2)}"/>`;
    }).join('')}</g>`);
  }
  o.push('</svg>');
  return o.join('');
}
