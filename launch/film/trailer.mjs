// The trailer: 32 seconds, cut like Joshua Tree's. It says who it is for in the first second, holds one shape still while the
// days change behind it, faster and faster, until it is payday; then short questions, the real app answering them full screen,
// the three devices, and the four tabs standing in the hills, which become the four strokes the gold one closes.
// score.mjs plays to these cuts: change a length here and change it there.
// Every length is in beats, 90 to the minute, so one beat is 20 frames. The app pictures in shots/ are the iPhone app on
// made-up numbers, taken by the "ios shots" workflow. The words are SF Pro outlines (words.json, type.swift, type.json).
import { V, X, W as BAR, TOP, BOT } from '/tools/icon.mjs';
import { scene, smooth, span, lerp, light } from './scene.mjs';

const W = 1920, H = 1080, BEAT = 20, FPS = 30, PIC = [1320, 2868];
const TYPE = await (await fetch('type.json')).json();
const PICS = ['light-far', 'light-tomorrow', 'light-today', 'light-paid', 'light-tab1', 'light-tab2', 'light-tab3', 'money-tools', 'dark-far', 'large-text', 'mac', 'watch'];
export const ready = () => Promise.all(PICS.map((n) => { const i = new Image(); i.src = `shots/${n}.png`; return i.decode(); }));
export const settle = (at) => Promise.all([...at.querySelectorAll('image')].map((i) => i.decode()));

// Other days, in the same scene.
const day = (o) => ({ ...V.dawn, glow: V.dawn.glow.map(([a, c]) => [a, c, 0]), ...o });
const NOON = day({ sky: [[0, '#1557B8'], [.4, '#2F80DA'], [.62, '#7FC2F5'], [.78, '#D3EDFD']], far: [[0, '#4F7FC4'], [.6, '#7FA9DC'], [1, '#B7D3EE']], lit: [[0, '#FFFFFF', 1], [1, '#FFFFFF', 0]], hill: [[0, '#2F9E7E'], [1, '#1E7A6B']], ground: [[0, '#14665F'], [1, '#0B4448']], foot: '#6FA6C8' });
const RAIN = day({ sky: [[0, '#2E4257'], [.4, '#4A6580'], [.62, '#7590A8'], [.78, '#A3B8C9']], far: [[0, '#4A6379'], [.6, '#6A849B'], [1, '#90A7BA']], lit: [[0, '#90A7BA', 0], [1, '#90A7BA', 0]], hill: [[0, '#2C5A62'], [1, '#1F454F']], ground: [[0, '#17363F'], [1, '#0C222B']], foot: '#5C7890' });
const DUSK = day({ sky: [[0, '#2A2470'], [.36, '#6A3FA0'], [.54, '#C4568F'], [.66, '#FF8059'], [.76, '#FFB347']], glow: [[0, '#FFD27A', .9], [.5, '#FF8A4E', .4], [1, '#FF8A4E', 0]], far: [[0, '#4B3A8C'], [.6, '#7E4C96'], [1, '#C9688F']], lit: [[0, '#FFB98A', 1], [1, '#FF8A6B', 0]], hill: [[0, '#38286F'], [1, '#261B57']], ground: [[0, '#1D1548'], [1, '#100B2E']], foot: '#8A5AA0' });
const SNOW = day({ sky: [[0, '#47699E'], [.4, '#6E93C4'], [.62, '#9CBBDD'], [.78, '#C6DAEE']], far: [[0, '#5577AB'], [.6, '#7F9FCB'], [1, '#B9D0EA']], lit: [[0, '#FFFFFF', 1], [1, '#FFFFFF', .25]], hill: [[0, '#F4F9FF'], [1, '#C5D9EF']], ground: [[0, '#5D80B3'], [1, '#34568A']], foot: '#8FAACC' });

const base = { w: W, h: H, scale: 1.16, at: [512, 508], glowW: 1.4, four: [0, 0, 0, 0], fifth: [0, 0] };
const svg = (inner, box = `0 0 ${W} ${H}`) => `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${box}" style="position:absolute;inset:0">${inner}</svg>`;
const pop = (t) => { t = Math.max(0, Math.min(1, t)); const u = t - 1; return 1 + 1.9 * u ** 3 + .9 * u * u; };
/** One line of type, centred on x with its baseline at y. a fades it in, and it comes up a few pixels as it does. */
const say = (text, y, a, fill = '#FFFFFF', x = W / 2) => `<path transform="translate(${x - TYPE[text].w / 2} ${y + 16 * (1 - a)})" d="${TYPE[text].d}" fill="${fill}" opacity="${a}"/>`;

/** A question over the hills, on a day of its own. */
const card = (text, sky) => (p, f) => scene({ ...base, scale: 1.3, at: [512, 440 - 10 * p], t: f / FPS, push: .02 * p, ...sky }) + svg(say(text, 470, smooth(span(f, 0, 7))));

/** The app, edge to edge. from and to are [left, top, width] in the picture's own pixels; k0 and k1 carry one camera move across a cut. */
const app = (pic, from, to = from, k0 = 0, k1 = 1, left) => (p) => {
  const [x, y, w] = from.map((v, i) => lerp(v, to[i], lerp(k0, k1, p))), img = (n, more = '') => `<image href="shots/${n}.png" width="${PIC[0]}" height="${PIC[1]}"${more}/>`;
  // left: the days left come from another picture of the same screen, so the countdown runs down to one date.
  return svg(img(pic) + (left ? `<clipPath id="left"><rect x="760" y="526" width="480" height="92"/></clipPath>${img(left, ' clip-path="url(#left)"')}` : ''), `${x} ${y} ${w} ${w * H / W}`);
};

/** The phone in the dawn, then in to its screen until the payment fills the frame. */
function phone(p, f, n) {
  const e = smooth(span(p, .28, .96)), s = .345 * (1.4545 / .345) ** e, x = W / 2 - 660 * s, y = lerp(H / 2 - 883 * .345, H / 2, e) - 551 * s, up = 60 * (1 - pop(p / .24));
  return scene({ ...base, k: 1, rise: 1, clouds: .6, drift: p, push: .05 + .3 * e, at: [512, 470] }) + svg(`<defs><clipPath id="ph"><rect width="${PIC[0]}" height="${PIC[1]}" rx="186"/></clipPath><filter id="ps" x="-40%" y="-20%" width="180%" height="150%"><feGaussianBlur stdDeviation="90"/></filter></defs>
<g transform="translate(${x} ${y + up}) scale(${s})"><rect x="-40" y="60" width="1400" height="2948" rx="226" fill="#06244A" opacity="${.45 * (1 - e)}" filter="url(#ps)"/><rect x="-40" y="-40" width="1400" height="2948" rx="226" fill="#0B0F18"/><rect x="-31" y="-31" width="1382" height="2930" rx="217" fill="none" stroke="#5B6B85" stroke-width="5"/><g clip-path="url(#ph)"><image href="shots/light-far.png" width="${PIC[0]}" height="${PIC[1]}"/></g></g>`);
}

/** One account on the Mac, the iPhone and the Watch, each up on its own beat. */
function devices(p, f) {
  const up = (at) => 700 * (1 - pop(span(f, at, at + 18))), z = 1 + .03 * p, dark = (x, y, w, h, r) => `<rect x="${x}" y="${y + 26}" width="${w}" height="${h}" rx="${r}" fill="#06244A" opacity=".42" filter="url(#ds)"/>`;
  return scene({ ...base, k: 1, clouds: .6, drift: p, at: [512, 470], push: .05 + .04 * p }) + svg(`<defs><filter id="ds" x="-30%" y="-30%" width="160%" height="170%"><feGaussianBlur stdDeviation="30"/></filter><clipPath id="dm"><rect width="800" height="620" rx="26"/></clipPath><clipPath id="dp"><rect width="${PIC[0]}" height="${PIC[1]}" rx="186"/></clipPath><clipPath id="dw"><rect width="416" height="496" rx="96"/></clipPath></defs>
<g transform="translate(${W / 2} ${H / 2}) scale(${z}) translate(${-W / 2} ${-H / 2})">
<g transform="translate(430 ${110 + up(0)})">${dark(0, 0, 960, 744, 31)}<g transform="scale(1.2)"><image href="shots/mac.png" width="800" height="620" clip-path="url(#dm)"/></g></g>
<g transform="translate(1262 ${228 + up(10)})">${dark(-9, -9, 356, 754, 52)}<g transform="scale(.256)"><rect x="-40" y="-40" width="1400" height="2948" rx="226" fill="#0B0F18"/><rect x="-31" y="-31" width="1382" height="2930" rx="217" fill="none" stroke="#5B6B85" stroke-width="5"/><image href="shots/light-paid.png" width="${PIC[0]}" height="${PIC[1]}" clip-path="url(#dp)"/></g></g>
<g transform="translate(300 ${560 + up(20)})">${dark(-22, -22, 309, 361, 92)}<rect x="284" y="92" width="16" height="66" rx="7" fill="#2A3344"/><rect x="-22" y="-22" width="309" height="361" rx="92" fill="#0B0F18"/><rect x="-19" y="-19" width="303" height="355" rx="89" fill="none" stroke="#5B6B85" stroke-width="2"/><image href="shots/watch.png" width="416" height="496" clip-path="url(#dw)" transform="scale(.637)"/></g></g>`);
}

// The app's screens, set deep enough in the hill that it cuts them where they are empty, standing where the four strokes will be. All of this is in the icon's own units.
const TABS = ['light-paid', 'light-tab1', 'light-tab2', 'dark-far'], WIDTH = 380, TALL = WIDTH * PIC[1] / PIC[0];
function stand(i, up, m) {
  const cx = lerp(512 + (i - 1.5) * 424, X[i], m), w = lerp(WIDTH, BAR, m), y = lerp(lerp(870, 100, up), TOP, m), h = lerp(TALL, BOT - TOP, m), rx = lerp(54, BAR / 2, m), x = cx - w / 2, b = lerp(10, 0, m), white = smooth(span(m, .1, .75));
  if (up <= .001) return '';
  return `<clipPath id="t${i}"><rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/></clipPath><rect x="${x - b}" y="${y + 18 - b}" width="${w + 2 * b}" height="${h}" rx="${rx + b}" fill="#06244A" opacity="${lerp(.3, .18, m)}" filter="url(#b1)"/>
<rect x="${x - b}" y="${y - b}" width="${w + 2 * b}" height="${h + 2 * b}" rx="${rx + b}" fill="#0B0F18" opacity="${1 - white}"/><g clip-path="url(#t${i})"><image href="shots/${TABS[i]}.png" x="${cx - WIDTH / 2}" y="${y}" width="${WIDTH}" height="${TALL}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#bar)" opacity="${white}"/><rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#foot)" opacity="${white}"/></g>`;
}
const WIDE = { scale: 1, at: [512, 556] }, END = { scale: 1, at: [512, 676] };
const view = (e) => ({ scale: lerp(WIDE.scale, END.scale, e), at: [512, lerp(WIDE.at[1], END.at[1], e)] });
const tabs = (p, f) => scene({ ...base, ...WIDE, k: 1, clouds: .6, drift: p, behind: [0, 1, 2, 3].map((i) => stand(i, pop(span(f, 2 + i * 10, 20 + i * 10)), 0)).join('') });
const morph = (p, f) => scene({ ...base, ...view(smooth(p) * .5), k: 1, clouds: .6, drift: 1, behind: [0, 1, 2, 3].map((i) => stand(i, 1, smooth(span(f, [4, 0, 0, 4][i], 22 + [4, 0, 0, 4][i])))).join('') });
function close(p, f) {
  const go = span(f, 0, 16), to = 1 - (1 - go) ** 3, a = (from) => smooth(span(f, from, from + 14));
  return scene({ ...base, ...view(.5 + .5 * smooth(span(f, 0, 34))), k: 1, clouds: .6, drift: 1 + .5 * p, four: [1, 1, 1, 1], fifth: [0, to], tip: .75 * Math.sin(Math.PI * go), gleam: f > 62 && f < 96 ? -.2 + 1.4 * smooth(span(f, 62, 96)) : null, sun: span(f, 12, 18) * (1 - smooth(span(f, 18, 60))) })
    + svg(say('Talli', 882, a(22)) + say('Every cheque, counted.', 962, a(30)) + say('talli.jaybulb.com', 1030, a(38)));
}

// The opening: [beat it starts on, the day]. The strokes come up on the first four beats; the gold one on beat 6.
const NIGHT = { k: .12, night: 1 };
const DAYS = [[0, NIGHT], [1, { p: RAIN, fall: 'rain', clouds: .25 }], [2, { p: NOON, clouds: .9 }], [3, { p: DUSK, clouds: .3 }], [3.5, { p: SNOW, fall: 'snow' }], [4, { p: NOON, clouds: .9 }], [4.5, { p: RAIN, fall: 'rain', clouds: .25 }],
  [5, { k: 0, night: 1 }], [5.25, { k: .3, night: .8 }], [5.5, { k: .5, night: .3 }], [5.75, { k: .75, clouds: .2 }], [6, { k: 1, clouds: .6 }]];
function count(p, f) {
  const b = f / BEAT, sky = DAYS.findLast(([at]) => b >= at)[1], go = span(b, 6, 6.75), to = 1 - (1 - go) ** 3;
  return scene({ ...base, scale: 1.04, at: [512, 580], ...sky, t: f / FPS + 3, phase: f / 260, drift: b / 10, push: .05 * smooth(p), four: [0, 1, 2, 3].map((i) => pop(span(b, i + .1, i + .75))), fifth: [0, to], tip: .75 * Math.sin(Math.PI * go), sun: span(b, 6.5, 6.8) * (1 - smooth(span(b, 6.8, 8.4))), gleam: null })
    + svg(say('Waiting on a cheque?', 1000, smooth(span(f, 3, 12)) * (1 - span(b, 5.7, 6))) + say('It’s payday.', 1000, smooth(span(b, 6.35, 6.8))));
}

const HOME = [0, 178, 1320], NEAR = [40, 206, 1240];
const SHOTS = [
  [8, count],
  [1.5, card('How much is it?', { k: .02, night: 1 })],
  [1.5, card('When does it land?', { k: .5, night: .25 })],
  [2.5, phone],
  [1, app('light-far', HOME, NEAR, 0, .4, 'light-tomorrow')],
  [1.5, app('light-far', HOME, NEAR, .4, 1, 'light-today')],
  [1.5, card('What did they send?', { p: RAIN, fall: 'rain', clouds: .25 })],
  [2, app('light-tab2', [20, 156, 1270], [38, 170, 1240])],
  [1.5, card('What else can you get?', { p: NOON, clouds: .5 })],
  [2, app('money-tools', [0, 452, 1320], [40, 505, 1200])],
  [1.5, card('Worried you’ll forget?', { p: DUSK })],
  [1.5, app('light-tab3', [15, 1716, 1290], [40, 1730, 1240])],
  [1.5, card('Easy to read.', { k: 1, clouds: .6 })],
  [.5, app('light-far', HOME, NEAR, 0, .15)],
  [.5, app('dark-far', HOME, NEAR, .15, .35)],
  [1.5, app('large-text', HOME, [25, 192, 1270])],
  [1.5, card('iPhone. Mac. Watch.', { k: .5, night: .25 })],
  [3, devices],
  [1.5, card('Free.', { k: 1, clouds: .6 })],
  [4, tabs],
  [1.5, morph],
  [6, close],
];
const AT = SHOTS.reduce((a, [b]) => [...a, a.at(-1) + b * BEAT], [0]);
export const FRAMES = AT.at(-1);
export function trailer(n) {
  const i = AT.findLastIndex((a) => n >= a), long = AT[i + 1] - AT[i], f = n - AT[i];
  return SHOTS[i][1](f / Math.max(1, long - 1), f, long);
}
