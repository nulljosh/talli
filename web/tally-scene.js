// Talli's picture: a tally being counted over the coast mountains, in dots of blue ink with the fifth stroke in gold, after Joshua Tree's Nimbus footer.
// The landing footer draws it on the page's own paper. Ink is the box's colour and gold its outline colour, both set in landing.css.
// Every square is wholly ink or wholly paper, so it sits in the page and not on it.
(function () {
  var FRAG = [
    'precision highp float;',
    'uniform vec2 res; uniform float time; uniform float count; uniform float grow; uniform vec3 paper; uniform vec3 paper2; uniform vec3 ink; uniform vec3 gold; uniform vec3 mouse; uniform vec4 lay;',
    'float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
    'float b2(vec2 a) { a = floor(a); return fract(a.x / 2.0 + a.y * a.y * 0.75); }',
    'float b8(vec2 a) { return b2(0.25 * a) * 0.0625 + b2(0.5 * a) * 0.25 + b2(a); }',   // Bayer's 8 by 8, without a table
    // a stroke from a to b, drawn only as far as k has got
    'float bar(vec2 p, vec2 a, vec2 b, float k) { vec2 pa = p - a, ba = (b - a) * max(k, 0.001); return k <= 0.0 ? 9.0 : length(pa - ba * clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0)); }',
    'float part(float n) { float k = clamp((count - n) / 0.62, 0.0, 1.0); return 1.0 - pow(1.0 - k, 3.0); }',
    // a ridge line: three sizes of tooth, so it reads as rock and not as a wave
    'float tri(float x) { return abs(fract(x) - 0.5) * 2.0; }',
    'float ridge(float x, float s) { return tri(x * 0.55 + s) * 0.60 + tri(x * 1.37 + s * 2.3) * 0.27 + tri(x * 3.9 + s * 5.1) * 0.09 + tri(x * 9.7 + s) * 0.04; }',
    'void main() {',
    '  vec2 id = floor(gl_FragCoord.xy), n = res; float th = b8(id) + 0.008;',
    '  vec2 q = (id + 0.5 - n * lay.xy) / (n.y * lay.z);',                                 // the tally is one unit tall
    '  vec2 m = (id + 0.5) - mouse.xy; float md = length(m), push = mouse.z * exp(-md * md / 300.0);',
    '  q -= push * normalize(m + 0.001) * 0.05;',                                          // the dots lean away from the pointer
    '  float r = 0.082, a = 9.0;',
    '  a = min(a, bar(q, vec2(-0.40, 0.42), vec2(-0.40, -0.42), part(0.0)));',
    '  a = min(a, bar(q, vec2(-0.135, 0.42), vec2(-0.135, -0.42), part(1.0)));',
    '  a = min(a, bar(q, vec2(0.135, 0.42), vec2(0.135, -0.42), part(2.0)));',
    '  a = min(a, bar(q, vec2(0.40, 0.42), vec2(0.40, -0.42), part(3.0)));',
    '  float sl = bar(q, vec2(-0.62, -0.25), vec2(0.62, 0.27), part(4.0));',               // the fifth, across the other four
    '  float four = step(a, r) * step(r + 0.045, sl), five = step(sl, r), solid = max(four, five);',
    '  float d = four > 0.5 ? a : sl, edge = solid * step(r - 1.6 / (n.y * lay.z), d);',
    '  float light = sin(q.x * 3.2 - q.y * 2.4 - time * 0.9);',                            // a soft light going round it
    '  float mark = max(edge, solid * step(th, 0.93 + 0.12 * light - push * 0.5));',
    // rings going out from the mark, one for each stroke that lands, dithered, gone before the edge
    '  float far = max(length(q * vec2(0.82, 1.0)) - 0.42, 0.0), rings = pow(0.5 + 0.5 * cos((far * 2.6 - time * 0.34) * 6.2832), 5.0) * exp(-far * 1.5) * 0.46;',
    '  float hit = fract(count), wash = count < 5.0 ? exp(-pow((far - hit * 1.1) * 7.0, 2.0)) * (1.0 - hit) * 0.55 : 0.0;',
    '  vec2 uv = id / n; float rim = smoothstep(0.0, 0.22, uv.x) * smoothstep(1.0, 0.78, uv.x) * smoothstep(1.0, 0.78, uv.y);',
    '  float ring = mouse.z * exp(-md * 0.09) * pow(0.5 + 0.5 * cos(md * 0.45 - time * 7.0), 3.0) * 0.5;',
    '  float air = (max(rings, wash) + ring) * rim * smoothstep(0.02, 0.10, min(a, sl) - r);',
    // the coast mountains: the far range pale, the near one darker, both thinning to mist at the foot
    '  float x = (id.x / n.y) + 0.4, h1 = lay.w * (0.52 + 0.62 * ridge(x, 0.13)), h2 = lay.w * (0.16 + 0.60 * ridge(x * 1.25, 0.61));',
    '  float drift = 0.05 * sin(uv.x * 9.0 + time * 0.35);',
    '  float far1 = step(uv.y, h1) * (0.10 + 0.34 * smoothstep(h1 - 0.30, h1, uv.y) + drift), near = step(uv.y, h2) * (0.16 + 0.62 * smoothstep(h2 - 0.34, h2, uv.y) + drift);',
    '  float land = uv.y < h2 ? near : far1, inLand = step(uv.y, max(h1, h2));',
    '  float halo = smoothstep(0.03, 0.09, min(a, sl) - r);',                              // paper round the mark, where it stands on the range
    '  float back = step(th, mix(air, land * halo, inLand));',
    // coming together: each dot has its own moment, from the middle out
    '  float when = hash(id) * 0.5 + length(uv - vec2(0.5, 0.4)) * 0.5, here = step(when, grow * 1.2);',
    '  float on = max(mark, back * (1.0 - solid) * here);',
    '  gl_FragColor = vec4(mix(mix(paper2, paper, uv.y), mix(ink, gold, five), on), 1.0);',
    '}'].join('\n');
  var NAMES = ['res', 'time', 'count', 'grow', 'paper', 'paper2', 'ink', 'gold', 'mouse', 'lay'];

  // draw({time, count, grow, mouse:[x,y,z], lay:[centre x, centre y, tally height, mountain height], paper, paper2, ink}); sizes in dots
  window.tallyScene = function (canvas) {
    var gl = canvas.getContext('webgl', { antialias: false, alpha: false, preserveDrawingBuffer: true });
    if (!gl) return null;
    var prog = gl.createProgram();
    [[gl.VERTEX_SHADER, 'attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }'], [gl.FRAGMENT_SHADER, FRAG]].forEach(function (t) {
      var sh = gl.createShader(t[0]); gl.shaderSource(sh, t[1]); gl.compileShader(sh); gl.attachShader(prog, sh);
    });
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
    gl.useProgram(prog);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    var loc = gl.getAttribLocation(prog, 'p'), at = {};
    gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    NAMES.forEach(function (k) { at[k] = gl.getUniformLocation(prog, k); });
    return function (o) {
      gl.viewport(0, 0, canvas.width, canvas.height); gl.uniform2f(at.res, canvas.width, canvas.height);
      gl.uniform1f(at.time, o.time); gl.uniform1f(at.count, o.count); gl.uniform1f(at.grow, o.grow);
      gl.uniform3fv(at.mouse, o.mouse || [-999, -999, 0]); gl.uniform4fv(at.lay, o.lay);
      gl.uniform3fv(at.paper, o.paper); gl.uniform3fv(at.paper2, o.paper2 || o.paper); gl.uniform3fv(at.ink, o.ink); gl.uniform3fv(at.gold, o.gold || o.ink);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };
  };

  // The footer: 30 pictures a second, only while on screen; one still picture under prefers-reduced-motion.
  var box = document.querySelector('.foot-scene'), canvas = box && box.querySelector('canvas'), draw = canvas && window.tallyScene(canvas);
  if (!draw) return;
  var DOT = 3, probe = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), paper, ink, gold;
  function rgb(css) { probe.fillStyle = css; probe.fillRect(0, 0, 1, 1); var d = probe.getImageData(0, 0, 1, 1).data; return [d[0] / 255, d[1] / 255, d[2] / 255]; }
  function colours() { paper = rgb(getComputedStyle(box.parentNode).backgroundColor); ink = rgb(getComputedStyle(box).color); gold = rgb(getComputedStyle(box).outlineColor); }
  var still = matchMedia('(prefers-reduced-motion: reduce)').matches, on = false, raf = 0, last = 0, t = 0, count = still ? 5 : 0, grow = still ? 1 : 0;
  var ptr = { x: -999, y: -999, to: 0, z: 0 };
  function paint() {
    var w = Math.ceil(box.clientWidth / DOT), h = Math.ceil(box.clientHeight / DOT);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; canvas.style.width = w * DOT + 'px'; canvas.style.height = h * DOT + 'px'; }
    draw({ time: t, count: count, grow: grow, mouse: [ptr.x / DOT, h - ptr.y / DOT, ptr.z], lay: [0.5, 0.58, 0.5, 0.42], paper: paper, ink: ink, gold: gold });
  }
  function loop(now) {
    raf = on && !still ? requestAnimationFrame(loop) : 0;
    if (now - last < 30) return;
    var dt = Math.min(0.1, (now - last) / 1000); last = now;
    t += dt; grow = Math.min(1, grow + dt / 1.6); if (t > 0.5) count = Math.min(5, count + dt * 2.6); ptr.z += (ptr.to - ptr.z) * Math.min(1, dt * 6);
    paint();
  }
  if (!still) addEventListener('pointermove', function (e) {
    if (!on) return; var b = box.getBoundingClientRect(); ptr.to = e.clientY > b.top && e.clientY < b.bottom ? 1 : 0; if (ptr.to) { ptr.x = e.clientX - b.left; ptr.y = e.clientY - b.top; }
  }, { passive: true });
  function start() {
    colours(); box.classList.add('live'); paint();
    new IntersectionObserver(function (es) {
      on = es[0].isIntersecting; cancelAnimationFrame(raf);
      if (on) { last = performance.now(); raf = still ? 0 : requestAnimationFrame(loop); if (still) paint(); }
    }, { rootMargin: '0px 0px -12% 0px' }).observe(box);
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () { colours(); paint(); });
    addEventListener('resize', paint);
  }
  // the colours come from landing.css, which waits on tokens.css's remote import
  if (document.readyState === 'complete') start(); else addEventListener('load', start);
})();
