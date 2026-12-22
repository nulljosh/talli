// The App Store banner: ten seconds, a loop. Night, the four strokes come up out of the hill, the gold one closes the count
// as the sun clears the ridge, it holds, and it goes back to night.
import { scene, smooth, span } from './scene.mjs';
export const FPS = 30, SECS = 10, FRAMES = FPS * SECS;
// header is the product page (about 21:9); search is the 3:2 one: closer in, so the tally carries more of the taller frame.
export const SHAPES = { header: { w: 3840, h: 1646, scale: 1.72, at: [512, 520], glowW: 2.1 }, search: { w: 2880, h: 1920, scale: 2.14, at: [512, 520], glowW: 1.4 } };
const up = (t) => { t = Math.max(0, Math.min(1, t)); const c = .7, u = t - 1; return 1 + (c + 1) * u * u * u + c * u * u; };   // a small overshoot, then rest
export const HOLD = 150;   // the frame for the still

export function banner(shape, n) {
  const t = (n % FRAMES) / FPS, back = smooth(span(t, 7.3, 9.7));
  const k = smooth(span(t, .2, 3.7)) * (1 - back);
  const four = [0, 1, 2, 3].map((i) => up(span(t, .3 + i * .5, 1.2 + i * .5)) * (1 - smooth(span(t, 7.75 + i * .16, 8.75 + i * .16))));
  const go = span(t, 2.55, 3.2), to = 1 - (1 - go) ** 3, from = smooth(span(t, 7.25, 7.85));
  const land = span(t, 3.1, 3.3) * (1 - smooth(span(t, 3.3, 4.8)));
  return scene({ ...SHAPES[shape], k, four, fifth: [from, to], tip: Math.sin(Math.PI * Math.min(1, go * 1.02)) * .75, gleam: t > 5.1 && t < 6.2 ? -.2 + 1.4 * smooth(span(t, 5.1, 6.2)) : null,
    sun: land + .25 * Math.sin(Math.PI * span(t, 4.2, 7.3)), rise: smooth(span(t, .5, 3.7)) * (1 - back), push: .045 * smooth(span(t, 0, 5.2)) * (1 - smooth(span(t, 6.4, 10))),
    phase: t / SECS, night: (1 - smooth(span(t, .9, 2.8))) + smooth(span(t, 8.2, 9.8)), clouds: .6 * smooth(span(t, 2.4, 4)) * (1 - smooth(span(t, 7.2, 8.6))), drift: span(t, 2.4, 8.6) });
}
