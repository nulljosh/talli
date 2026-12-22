// Talli's icon, drawn as layers. Back to front: sky, glow, far (the North Shore, the Lions on the right),
// four (the tally strokes), ground (the hills they stand in), fifth (the gold stroke that closes the five).
// node tools/make-icons.mjs writes every icon file in the repo from this.
export const LAYERS = ['sky', 'glow', 'far', 'four', 'ground', 'fifth'];
export const X = [290, 438, 586, 734], W = 98, TOP = 196, BOT = 910, SLASH = [182, 676, 842, 318];
const g = (a) => a.map(([o, c, op]) => `<stop offset="${o}" stop-color="${c}"${op == null ? '' : ` stop-opacity="${op}"`}/>`).join('');
const bars = X.map((x) => `<rect x="${x - W / 2}" y="${TOP}" width="${W}" height="${BOT - TOP}" rx="${W / 2}"/>`).join('');
const slash = `M${SLASH[0]} ${SLASH[1]}L${SLASH[2]} ${SLASH[3]}`;

// opts.only: draw just these layers on a clear background. opts.round: clip to the app-icon corner. opts.fade: the sky fades out towards the top (for Icon Composer, where the fill shows through).
export function icon(v, opts = {}) {
  const has = (n) => !opts.only || opts.only.includes(n);
  const a = Math.atan2(SLASH[3] - SLASH[1], SLASH[2] - SLASH[0]), nx = Math.sin(a), ny = -Math.cos(a), mx = (SLASH[0] + SLASH[2]) / 2, my = (SLASH[1] + SLASH[3]) / 2;
  const defs = `<defs>
<linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">${g(v.sky)}</linearGradient>
<radialGradient id="glow" gradientUnits="userSpaceOnUse" cx="0" cy="0" r="1" gradientTransform="translate(${v.sun[0]} ${v.sun[1]}) scale(${v.glowR[0]} ${v.glowR[1]})">${g(v.glow)}</radialGradient>
<linearGradient id="far" gradientUnits="userSpaceOnUse" x1="0" y1="500" x2="0" y2="820">${g(v.far)}</linearGradient>
<linearGradient id="lit" x1="0" y1="0" x2="0" y2="1">${g(v.lit)}</linearGradient>
<linearGradient id="ground" gradientUnits="userSpaceOnUse" x1="0" y1="776" x2="0" y2="1024">${g(v.ground)}</linearGradient>
<linearGradient id="hill" gradientUnits="userSpaceOnUse" x1="0" y1="756" x2="0" y2="936">${g(v.hill)}</linearGradient>
<linearGradient id="bar" gradientUnits="userSpaceOnUse" x1="0" y1="${TOP}" x2="0" y2="${BOT}">${g(v.bar)}</linearGradient>
<linearGradient id="foot" gradientUnits="userSpaceOnUse" x1="0" y1="600" x2="0" y2="850">${g([[0, v.foot, 0], [.45, v.foot, .06], [.75, v.foot, .2], [1, v.foot, .45]])}</linearGradient>
<linearGradient id="gold" gradientUnits="userSpaceOnUse" x1="${SLASH[0]}" y1="${SLASH[1]}" x2="${SLASH[2]}" y2="${SLASH[3]}">${g(v.gold)}</linearGradient>
<linearGradient id="edge" gradientUnits="userSpaceOnUse" x1="${mx - nx * W / 2}" y1="${my - ny * W / 2}" x2="${mx + nx * W / 2}" y2="${my + ny * W / 2}">${g(v.edge)}</linearGradient>
<linearGradient id="fadeg" x1="0" y1="0" x2="0" y2="1">${g([[.1, '#000'], [.42, '#fff']])}</linearGradient>
<mask id="fade" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><rect width="1024" height="1024" fill="url(#fadeg)"/></mask>
<filter id="b1" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="22"/></filter>
<filter id="b2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="13"/></filter>
<clipPath id="cf">${bars}</clipPath><clipPath id="round"><rect width="1024" height="1024" rx="230"/></clipPath></defs>`;
  const o = [];
  if (has('sky')) o.push(`<rect width="1024" height="1024" fill="url(#sky)"${opts.fade ? ' mask="url(#fade)"' : ''}/>`);
  if (has('glow')) o.push('<rect width="1024" height="1024" fill="url(#glow)"/>');
  if (has('far')) {
    o.push('<path fill="url(#far)" d="M-20 650L66 594L104 612L178 516C184 509 192 509 198 516L304 640C340 680 420 706 520 708S680 684 730 624L798 540C803 534 810 534 815 540L846 578L904 494C909 487 917 487 922 494L1044 640V1044H-20Z"/>');
    // the side of each peak that faces the sun, fading out before the foot
    for (const d of ['M178 516C184 509 192 509 198 516L304 640L326 664H248L214 596Z', 'M798 540C803 534 810 534 815 540L800 606L770 664H694L730 624Z', 'M904 494C909 487 917 487 922 494L908 578L884 652H822L846 578Z']) o.push(`<path fill="url(#lit)" d="${d}"/>`);
  }
  if (has('four')) o.push(`<g fill="${v.shade}" fill-opacity="${v.shadeA}" filter="url(#b1)" transform="translate(0 18)">${bars}</g><g fill="url(#bar)">${bars}</g><g fill="url(#foot)">${bars}</g>`);
  if (has('ground')) o.push('<path fill="url(#hill)" d="M0 778C120 742 236 752 356 788S612 836 748 794S944 742 1024 752V1024H0Z"/><path fill="url(#ground)" d="M0 878C150 822 318 836 486 874S824 904 1024 836V1024H0Z"/>');
  if (has('fifth')) o.push(`<g fill="none" stroke-linecap="round"><g clip-path="url(#cf)"><path d="${slash}" stroke="${v.cast}" stroke-opacity="${v.castA}" stroke-width="${W}" filter="url(#b2)" transform="translate(6 24)"/></g><path d="${slash}" stroke="url(#gold)" stroke-width="${W}"/><path d="${slash}" stroke="url(#edge)" stroke-width="${W}"/></g>`);
  const size = opts.size ? ` width="${opts.size}" height="${opts.size}"` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg"${size} viewBox="0 0 1024 1024">${defs}${opts.round ? `<g clip-path="url(#round)">${o.join('')}</g>` : o.join('')}</svg>`;
}

// The tinted icon: greys on black, which iOS colours itself.
export function mono() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024"><defs><linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1c1c1e"/><stop offset="1" stop-color="#000"/></linearGradient><linearGradient id="bar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset="1" stop-color="#8e8e93"/></linearGradient>
<mask id="k" maskUnits="userSpaceOnUse" x="0" y="0" width="1024" height="1024"><rect width="1024" height="1024" fill="#fff"/><path d="${slash}" stroke="#000" stroke-width="${W + 56}" stroke-linecap="round"/></mask></defs>
<rect width="1024" height="1024" fill="url(#bg)"/><g fill="url(#bar)" mask="url(#k)">${X.map((x) => `<rect x="${x - W / 2}" y="${TOP}" width="${W}" height="${BOT - TOP - 96}" rx="${W / 2}"/>`).join('')}</g><path d="${slash}" stroke="#fff" stroke-width="${W}" stroke-linecap="round"/></svg>`;
}

const base = { gold: [[0, '#FF9A1F'], [.5, '#FFBC2F'], [1, '#FFDC6B']], edge: [[0, '#C25E00', .3], [.3, '#C25E00', 0], [.8, '#FFF6D6', 0], [1, '#FFF6D6', .5]], bar: [[0, '#FFFFFF'], [1, '#EAF3FC']], shade: '#06244A', shadeA: .3, cast: '#1B4C86', castA: .45, sun: [560, 700], glowR: [640, 240] };
export const V = {
  // dawn is the icon. night is the same scene before the sun is up, for dark mode.
  dawn: { ...base, sky: [[0, '#1A4C9C'], [.34, '#3F86D6'], [.54, '#8FC4F2'], [.66, '#FFD9A0'], [.74, '#FFB067']], glow: [[0, '#FFE7A8', .95], [.5, '#FFC46B', .45], [1, '#FFC46B', 0]], far: [[0, '#4A74BD'], [.6, '#7C93CF'], [1, '#C79FB0']], lit: [[0, '#FFE3C0', 1], [1, '#FFB27A', 0]], hill: [[0, '#2A5CA0'], [1, '#1B4684']], ground: [[0, '#143E76'], [1, '#0A2850']], foot: '#6C86BE' },
  night: { ...base, sky: [[0, '#050E22'], [.36, '#0B2350'], [.56, '#1F4A8C'], [.67, '#B8735A'], [.75, '#E0884C']], glow: [[0, '#FFC98A', .8], [.5, '#F08A4E', .35], [1, '#F08A4E', 0]], far: [[0, '#16305F'], [.6, '#2A3F78'], [1, '#6E5375']], lit: [[0, '#F2B48E', .85], [1, '#D97F5A', 0]], hill: [[0, '#0F2A58'], [1, '#0A1F44']], ground: [[0, '#081A3A'], [1, '#030B1C']], foot: '#3F5488', bar: [[0, '#FFFFFF'], [1, '#DCE8F6']], shade: '#000814', shadeA: .45, cast: '#0A2147', castA: .55 },
};
// The two colours Icon Composer paints behind the layers, top then bottom, for light and dark.
export const FILL = { light: ['#1A4C9C', '#2A62B0'], dark: ['#050E22', '#0B2350'] };
