import { COLORS } from './colors.js?v=3';

const $ = id => document.getElementById(id);
const ROUNDS = 5, MAX = 5000;
const maxZoom = () => exploring ? Math.max(5, Math.min(32, Math.sqrt(names.length) / 2)) : 12; // Bigger sets have more to zoom into.

/* ---------- Color wheel geometry ----------
   Like a painter's wheel, warm hues get more room than in plain HSV, because most named colors
   (ochres, browns, reds) live there. Each pair is [HSV hue, angle on the wheel] in degrees. */
const STOPS = [[0, 0], [30, 55], [60, 105], [120, 165], [180, 210], [240, 265], [300, 315], [360, 360]];
function warp(x, from, to) {
  for (let i = 1; i < STOPS.length; i++) {
    const a = STOPS[i - 1], b = STOPS[i];
    if (x <= b[from]) return a[to] + (x - a[from]) / (b[from] - a[from]) * (b[to] - a[to]);
  }
  return 360;
}
const mod = x => ((x % 360) + 360) % 360;
const RAD = Math.PI / 180;

function toHsv(hex) {
  const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
  const v = Math.max(r, g, b), d = v - Math.min(r, g, b);
  const h = !d ? 0 : v === r ? (g - b) / d : v === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: mod(h * 60), s: v ? d / v : 0, v };
}
function toRgb(h, s, v) {
  const f = n => { const k = (n + h / 60) % 6; return Math.round(255 * v * (1 - s * Math.max(0, Math.min(k, 4 - k, 1)))); };
  return [f(5), f(3), f(1)];
}
// Wheel positions use a unit disc: red at the top, hue running clockwise, y pointing down.
function toPoint(hsv) {
  const a = (warp(hsv.h, 0, 1) - 90) * RAD;
  return { x: Math.cos(a) * hsv.s, y: Math.sin(a) * hsv.s };
}
function rgbAt(x, y, v) {
  return toRgb(warp(mod(Math.atan2(y, x) / RAD + 90), 1, 0), Math.min(1, Math.hypot(x, y)), v);
}
const css = rgb => `rgb(${rgb.join(',')})`;
const inkOn = ([r, g, b]) => (r * 299 + g * 587 + b * 114) / 1000 > 140 ? '#111' : '#fff';

// Share of the wheel's width between two points, and GeoGuessr-style exponential points for it.
const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) / 2;
const score = d => Math.round(MAX * Math.exp(-6 * Math.max(0, d - 0.01)));

/* ---------- The wheel image, drawn once at full brightness ---------- */
const SIZE = 1024;
const disc = document.createElement('canvas');
disc.width = disc.height = SIZE;
{
  const c = disc.getContext('2d'), img = c.createImageData(SIZE, SIZE);
  for (let j = 0, p = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++, p += 4) {
    const [r, g, b] = rgbAt((i + .5) / SIZE * 2 - 1, (j + .5) / SIZE * 2 - 1, 1);
    img.data[p] = r; img.data[p + 1] = g; img.data[p + 2] = b; img.data[p + 3] = 255;
  }
  c.putImageData(img, 0, 0);
}

/* ---------- Game state ---------- */
const DECKS = { books: [...COLORS.werner.map(c => [...c, 'werner']), ...COLORS.ridgway.map(([n, h]) => [n, h, '', '', '', 'ridgway'])] };
for (const key of ['maerz', 'garden', 'fabric', 'japan', 'web', 'wiki', 'xkcd']) {
  DECKS[key] = COLORS[key].map(([n, h, local]) => [n, h, '', '', '', key, local]);
}
const SETS = Object.keys(DECKS);
DECKS.mix = SETS.flatMap(key => DECKS[key]);
const SOURCES = {
  werner: 'Werner’s Nomenclature of Colours, 1821', ridgway: 'Ridgway’s Color Standards, 1912', maerz: 'Dictionary of Color, 1930',
  garden: 'Horticultural Colour Charts', fabric: 'Standard Color Card of America', japan: 'traditional color of Japan',
  web: 'Web color name', wiki: 'Wikipedia’s lists of colors', xkcd: 'xkcd color survey, 2010',
};
const store = {
  get(k) { try { return localStorage.getItem('color-guessor-' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('color-guessor-' + k, v); } catch { /* Private mode: just don't save. */ } },
};
let exploring = false, probe = null; // Explore mode and the spot tapped in it.
let deck, round, target, pin, revealed, results = [];
const seen = new Set();

// Pick a hue region first, then a color in it, so the many browns and buffs don't crowd out the rest.
function pickColor() {
  // The mix picks a set first, or the biggest one would fill most rounds.
  const cards = DECKS[deck === 'mix' ? SETS[Math.floor(Math.random() * SETS.length)] : deck];
  let pool = cards.filter(c => !seen.has(c[0].toLowerCase()));
  if (pool.length < 30) { seen.clear(); pool = cards; }
  const regions = Array.from({ length: 8 }, () => []);
  for (const c of pool) regions[Math.floor(warp(toHsv(c[1]).h, 0, 1) / 45) % 8].push(c);
  const filled = regions.filter(r => r.length);
  const region = filled[Math.floor(Math.random() * filled.length)];
  const c = region[Math.floor(Math.random() * region.length)];
  seen.add(c[0].toLowerCase());
  const hsv = toHsv(c[1]);
  const [name, hex, animal, plant, mineral, source, local] = c;
  return { name, hex, animal, plant, mineral, source, local, v: hsv.v, rgb: toRgb(hsv.h, hsv.s, hsv.v), ...toPoint(hsv) };
}

const sum = () => results.reduce((t, r) => t + r.points, 0);
function progress() {
  $('progress').innerHTML = `<span>Round ${round}/${ROUNDS}</span> <span>${sum().toLocaleString('en-US')} points</span>`;
}
function newGame() {
  results = []; round = 0;
  $('game').classList.remove('over');
  $('final').hidden = true;
  nextRound();
}
function nextRound() {
  round++; target = pickColor(); pin = null; revealed = false;
  $('name').textContent = target.name;
  $('source').textContent = credit(target);
  $('ask').hidden = false;
  $('result').hidden = true;
  $('picked').hidden = false; showPicked();
  $('go').disabled = true; $('go').textContent = 'Place your pin';
  $('pin-text').textContent = '';
  progress();
  stopTween();
  view = { k: 1, x: 0, y: 0 };
  draw();
}
// A big flat square of the color under the pin, since the wheel's gradient makes it hard to judge.
function showPicked() {
  const p = exploring ? probe : pin, el = $('picked');
  const rgb = p && rgbAt(p.x, p.y, exploring ? light() : target.v);
  el.classList.toggle('empty', !rgb);
  el.style.background = rgb ? css(rgb) : ''; el.style.color = rgb ? inkOn(rgb) : '';
}
function setPin(p) {
  if (revealed && !exploring) return;
  const r = Math.hypot(p.x, p.y);
  if (r > 1.12) return;
  p = r > 1 ? { x: p.x / r, y: p.y / r } : p;
  if (exploring) { probe = p; showNearest(); return; }
  pin = p;
  $('go').disabled = false; $('go').textContent = 'Guess';
  showPicked();
  draw();
}
function guess() {
  if (!pin || revealed) return;
  revealed = true;
  const d = gap(pin, target), points = score(d), mine = rgbAt(pin.x, pin.y, target.v);
  results.push({ target, pin, mine, points });
  const pct = d * 100;
  $('points').innerHTML = `<b>${points.toLocaleString('en-US')}</b> points, ${pct < 1 ? 'less than 1%' : Math.round(pct) + '%'} of the wheel away`;
  for (const [id, rgb] of [['yours', mine], ['actual', target.rgb]]) {
    $(id).style.background = css(rgb); $(id).style.color = inkOn(rgb);
  }
  const found = [['Animal', target.animal], ['Plant', target.plant], ['Mineral', target.mineral]].filter(x => x[1]);
  $('note').textContent = found.length ? 'Where the book says to find it. ' + found.map(([k, v]) => `${k}: ${v}.`).join(' ') : '';
  $('ask').hidden = true;
  $('result').hidden = false; $('picked').hidden = true;
  $('go').textContent = round < ROUNDS ? 'Next color' : 'See your score';
  progress();
  resize();
  const k = Math.max(1, Math.min(4, 0.55 / Math.max(gap(pin, target) * 2, .01)));
  tween({ k, x: (pin.x + target.x) / 2, y: (pin.y + target.y) / 2 });
}
// Visit counts only: no scores, names or anything typed.
function count(action) { window.goatcounter?.count?.({ path: 'color-guessor: ' + action, title: 'Color Guessor', event: true }); }
function finish() {
  count('finished');
  const total = sum(), old = Number(store.get('best-' + deck)) || 0;
  if (total > old) store.set('best-' + deck, total);
  $('total').innerHTML = `${total.toLocaleString('en-US')}<small>out of ${(ROUNDS * MAX).toLocaleString('en-US')}</small>`;
  $('best').textContent = total > old ? (old ? `New high score. Your old best was ${old.toLocaleString('en-US')}.` : 'That’s your first high score. Try to beat it.')
    : `Your high score is ${old.toLocaleString('en-US')}.`;
  $('rounds').replaceChildren(...results.map((r, i) => {
    const li = document.createElement('li');
    li.innerHTML = '<div class="swatches" aria-hidden="true"><span></span><span></span></div><div><p class="n"></p><p class="p"></p></div>';
    const [a, b] = li.querySelectorAll('.swatches span');
    a.style.background = css(r.mine); b.style.background = css(r.target.rgb);
    li.querySelector('.n').textContent = `${i + 1}. ${r.target.name}`;
    li.querySelector('.p').textContent = `${r.points.toLocaleString('en-US')} points`;
    return li;
  }));
  $('progress').textContent = '';
  $('game').classList.add('over');
  $('final').hidden = false;
  paintRecap();
  scrollTo(0, 0);
  $('again').focus({ preventScroll: true });
}
$('go').onclick = () => { if (!revealed) guess(); else if (round < ROUNDS) nextRound(); else finish(); };
$('again').onclick = newGame;
$('deck').onchange = () => {
  deck = $('deck').value; store.set('deck', deck);
  if (exploring) loadNames(); else newGame();
};

/* ---------- View and drawing ---------- */
const canvas = $('wheel'), ctx = canvas.getContext('2d');
let W = 0, H = 0, R = 1, view = { k: 1, x: 0, y: 0 }; // k is zoom; x, y is the wheel point at the center.
const toScreen = p => ({ x: W / 2 + (p.x - view.x) * R * view.k, y: H / 2 + (p.y - view.y) * R * view.k });
const toWheel = (sx, sy) => ({ x: (sx - W / 2) / (R * view.k) + view.x, y: (sy - H / 2) / (R * view.k) + view.y });

function clampView() {
  view.k = Math.max(1, Math.min(maxZoom(), view.k));
  const far = (1 - 1 / view.k) * 1.1, r = Math.hypot(view.x, view.y);
  if (r > far) { view.x *= far / (r || 1); view.y *= far / (r || 1); }
}
function resize() {
  const box = canvas.getBoundingClientRect(), dpr = Math.min(3, devicePixelRatio || 1);
  if (!box.width || !box.height) return;
  W = box.width; H = box.height; R = Math.max(20, Math.min(W, H) / 2 - 10);
  covered = [[0, 0, $('mode').offsetWidth, $('mode').offsetHeight], [W - 44, H - 146, 44, 146]].map(([left, y0, w, h]) => ({ left, w, y0, y1: y0 + h }));
  const w = Math.round(W * dpr), h = Math.round(H * dpr);
  if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  draw();
}
new ResizeObserver(resize).observe(canvas);

let queued = false;
function draw() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => { queued = false; paint(); });
}
function paint() {
  if (!target || !W) return;
  clampView();
  ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const c = toScreen({ x: 0, y: 0 }), r = R * view.k;
  ctx.save();
  ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, 7); ctx.clip();
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(disc, c.x - r, c.y - r, r * 2, r * 2);
  ctx.fillStyle = `rgba(0,0,0,${1 - (exploring ? light() : target.v)})`; // Dimming evenly is the same as lowering HSV value.
  ctx.fillRect(0, 0, W, H);
  ctx.restore();

  if (exploring) {
    drawNames();
    if (probe) drawPin(ctx, toScreen(probe), rgbAt(probe.x, probe.y, light()), 1);
  } else if (revealed) {
    drawLink(ctx, toScreen(pin), toScreen(target));
    drawRing(ctx, toScreen(target), target.rgb, 13);
  }
  if (pin && !exploring) drawPin(ctx, toScreen(pin), rgbAt(pin.x, pin.y, target.v), 1);
  $('in').disabled = view.k >= maxZoom() - .01;
  $('out').disabled = view.k <= 1.01;
  $('fit').hidden = view.k <= 1.01;
}
// The tip marks the exact spot and the head shows the color under it, clear of your finger.
function drawPin(ctx, p, rgb, size, label) {
  const up = p.y < 56 * size ? -1 : 1; // Hang below the spot near the top edge.
  ctx.save();
  ctx.translate(p.x, p.y); ctx.scale(size, size * up);
  ctx.beginPath(); ctx.arc(0, -35, 15, Math.PI * .83, Math.PI * .17); ctx.lineTo(0, 0); ctx.closePath();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7; ctx.strokeStyle = '#000'; ctx.stroke();
  ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = css(rgb); ctx.fill();
  ctx.restore();
  if (label) drawLabel(ctx, { x: p.x, y: p.y - 35 * size * up }, rgb, label);
}
function drawLink(ctx, a, b) {
  for (const [color, width] of [['#000', 5], ['#fff', 2.5]]) {
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(width < 4 ? [7, 6] : []);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.setLineDash([]);
}
function drawRing(ctx, p, rgb, r, label) {
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
  ctx.fillStyle = css(rgb); ctx.fill();
  ctx.lineWidth = 7; ctx.strokeStyle = '#000'; ctx.stroke();
  ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke();
  if (label) drawLabel(ctx, p, rgb, label);
}
function drawLabel(ctx, p, rgb, label) {
  ctx.font = '700 13px system-ui,sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = inkOn(rgb); ctx.fillText(label, p.x, p.y + .5);
}

/* ---------- All five rounds on one wheel, for the end screen ---------- */
function paintRecap() {
  const el = $('recap'), size = el.clientWidth, dpr = Math.min(3, devicePixelRatio || 1);
  if (!size || !results.length) return;
  el.width = el.height = Math.round(size * dpr);
  const c = el.getContext('2d'), r = size / 2 - 14;
  c.scale(dpr, dpr);
  c.save();
  c.beginPath(); c.arc(size / 2, size / 2, r, 0, 7); c.clip();
  c.drawImage(disc, size / 2 - r, size / 2 - r, r * 2, r * 2);
  // Each round had its own brightness, so show the average here. The markers keep their true colors.
  c.fillStyle = `rgba(0,0,0,${1 - results.reduce((t, x) => t + x.target.v, 0) / results.length})`;
  c.fillRect(0, 0, size, size);
  c.restore();
  const at = p => ({ x: size / 2 + p.x * r, y: size / 2 + p.y * r });
  for (const x of results) drawLink(c, at(x.pin), at(x.target));
  results.forEach((x, i) => drawRing(c, at(x.target), x.target.rgb, 13, i + 1));
  results.forEach((x, i) => drawPin(c, at(x.pin), x.mine, .8, i + 1));
}
new ResizeObserver(() => { if (!$('final').hidden) paintRecap(); }).observe($('recap'));

/* ---------- Explore mode: names pinned to the wheel like places on a map ---------- */
const light = () => $('bright').value / 100;
let names = [], paused = null, covered = []; // covered: where buttons sit on the wheel.

// Names with a low rank win when labels compete for room. xkcd's list runs from rarest to most used;
// the other sets have no usage data, so a fixed shuffle keeps their labels from changing as you move.
function hash(s) {
  let h = 2166136261;
  for (const c of s) h = Math.imul(h ^ c.codePointAt(0), 16777619);
  return ((h ^ h >>> 15) >>> 0) / 2 ** 32;
}
function loadNames() {
  const survey = COLORS.xkcdAll.map(([n, h]) => [n, h, '', '', '', 'xkcd']);
  const common = new Map(survey.map((c, i) => [c, 1 - i / survey.length]));
  const cards = deck === 'xkcd' ? survey : deck === 'mix' ? [...DECKS.mix.filter(c => c[5] !== 'xkcd'), ...survey] : DECKS[deck];
  names = cards.map(c => {
    const hsv = toHsv(c[1]);
    return { name: c[0], rank: common.get(c) ?? .15 + hash(c[0]) * .85, source: c[5], local: c[6], v: hsv.v, rgb: toRgb(hsv.h, hsv.s, hsv.v), ...toPoint(hsv) };
  }).sort((a, b) => a.rank - b.rank);
  showNearest();
}
const NAME_FONT = '600 13px system-ui,sans-serif';
const SAME = .04;
let labels = [];
function drawNames() {
  ctx.font = NAME_FONT; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const v = light(), most = Math.max(12, W * H / 12000);
  const here = [];
  for (const n of names) {
    const p = toScreen(n);
    if (p.x > 0 && p.y > 0 && p.x < W && p.y < H) here.push([n, p]);
  }
  // Filled labels must match the wheel behind them, so they need nearly its brightness. Where those are few,
  // add darker and lighter names as plain gray labels with an arrow. Tapping one goes to its brightness.
  const off = n => Math.abs(n.v - v) > SAME;
  const dots = here.filter(([n]) => !off(n));
  for (const reach of [.1, .2, .35]) {
    if (dots.length >= 12) break;
    dots.push(...here.filter(([n]) => off(n) && Math.abs(n.v - v) <= reach && !dots.some(d => d[0] === n)).slice(0, 12 - dots.length));
  }
  const placed = [], used = new Set(), blocked = [...covered];
  if (probe) { const p = toScreen(probe); blocked.push({ left: p.x - 18, w: 36, y0: p.y - 54, y1: p.y + 4 }); }
  for (const [n, p] of dots) {
    if (placed.length >= most || used.has(n.name.toLowerCase())) continue;
    n.width ||= ctx.measureText(n.name).width + 14;
    const text = off(n) ? `${n.v < v ? '▼' : '▲'} ${n.name}` : n.name;
    const w = Math.min(n.width + (off(n) ? 36 : 0), W - 4), left = Math.max(2, Math.min(W - w - 2, p.x - w / 2));
    const top = p.y > 36 ? p.y - 33 : p.y + 9; // Chip above the dot, or below it at the top edge.
    const box = { n, text, p, left, top, w, y0: Math.min(top, p.y - 5), y1: Math.max(top + 24, p.y + 5) };
    if ([...blocked, ...placed].some(b => left < b.left + b.w + 6 && b.left < left + w + 6 && box.y0 < b.y1 + 5 && b.y0 < box.y1 + 5)) continue;
    placed.push(box); used.add(n.name.toLowerCase());
  }
  // Once zoomed in, mark the names that didn't fit, so you can tell there's more to find.
  if (view.k > 2) for (const [n, p] of dots) dot(p, 2.5, off(n) ? '#555' : css(n.rgb));
  labels = placed;
  for (const b of placed) {
    const fill = off(b.n) ? '#555' : css(b.n.rgb);
    dot(b.p, 4, fill);
    ctx.beginPath(); ctx.roundRect(b.left, b.top, b.w, 24, 6);
    ctx.lineWidth = 3.5; ctx.strokeStyle = '#0009'; ctx.stroke();
    ctx.lineWidth = 2; ctx.strokeStyle = '#fff'; ctx.stroke();
    ctx.fillStyle = fill; ctx.fill();
    if (off(b.n)) { // Gray label, with its true color in a small square.
      ctx.beginPath(); ctx.roundRect(b.left + 6, b.top + 6, 12, 12, 2.5);
      ctx.fillStyle = css(b.n.rgb); ctx.fill(); ctx.lineWidth = 1; ctx.strokeStyle = '#fff'; ctx.stroke();
      ctx.fillStyle = '#fff'; ctx.fillText(b.text, b.left + b.w / 2 + 8, b.top + 12.5, b.w - 28);
    } else {
      ctx.fillStyle = inkOn(b.n.rgb); ctx.fillText(b.text, b.left + b.w / 2, b.top + 12.5, b.w - 8);
    }
  }
}
function dot(p, r, fill) {
  ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, 7);
  ctx.lineWidth = 3; ctx.strokeStyle = '#0009'; ctx.stroke();
  ctx.lineWidth = 1.5; ctx.strokeStyle = '#fff'; ctx.stroke();
  ctx.fillStyle = fill; ctx.fill();
}
const credit = n => (n.local ? n.local + ', ' : '') + SOURCES[n.source];
function showNearest() {
  showPicked(); draw();
  if (!probe) {
    $('name').textContent = 'Explore the names';
    $('source').textContent = 'Zoom in for more names, or tap a spot. ▲ is lighter than the wheel, ▼ is darker.';
    $('near').replaceChildren();
    return;
  }
  const v = light(), seenNames = new Set(), best = [];
  const sorted = names.map(n => [Math.hypot(n.x - probe.x, n.y - probe.y, n.v - v), n]).sort((a, b) => a[0] - b[0]);
  for (const [, n] of sorted) {
    if (!seenNames.has(n.name.toLowerCase())) { seenNames.add(n.name.toLowerCase()); best.push(n); }
    if (best.length === 4) break;
  }
  $('name').textContent = best[0].name;
  $('source').textContent = 'Closest name. ' + credit(best[0]);
  $('near').replaceChildren(...best.map(n => {
    const li = document.createElement('li'), chip = document.createElement('i');
    chip.style.background = css(n.rgb);
    li.append(chip, n.name);
    return li;
  }));
}
function explore(on) {
  if (on === exploring) return;
  stopTween();
  if (on) paused = { view, deck, over: $('game').classList.contains('over') };
  exploring = on;
  history.replaceState(null, '', on ? '#explore' : location.pathname + location.search);
  $('game').classList.toggle('exploring', on);
  for (const id of ['near', 'light']) $(id).hidden = !on;
  for (const id of ['go', 'progress', 'ask']) $(id).hidden = on;
  $('mode').textContent = on ? 'Back to game' : 'Explore names';
  canvas.setAttribute('aria-label', on ? 'Color wheel with names. Arrow keys move the pin, plus and minus zoom.'
    : 'Color wheel. Arrow keys move the pin, plus and minus zoom, Enter guesses.');
  $('pin-text').textContent = '';
  if (on) {
    count('explored');
    $('game').classList.remove('over'); $('final').hidden = true;
    $('result').hidden = true; $('picked').hidden = false;
    probe = null; view = { k: 1, x: 0, y: 0 };
    loadNames();
    scrollTo(0, 0);
  } else if (paused.over || paused.deck !== deck) newGame(); // The set changed, or the last game was finished.
  else {
    view = paused.view;
    $('name').textContent = target.name; $('source').textContent = credit(target);
    $('ask').hidden = revealed; $('result').hidden = !revealed; $('picked').hidden = revealed;
    showPicked();
  }
  resize();
}
$('mode').onclick = () => explore(!exploring);
$('browse').onclick = () => explore(true);
$('bright').oninput = showNearest;

/* ---------- Zooming and panning ---------- */
function zoomAt(sx, sy, factor) {
  const p = toWheel(sx, sy);
  view.k = Math.max(1, Math.min(maxZoom(), view.k * factor));
  const q = toWheel(sx, sy);
  view.x += p.x - q.x; view.y += p.y - q.y;
  clampView(); draw();
}
let anim = 0;
function stopTween() { cancelAnimationFrame(anim); }
function tween(to) {
  stopTween();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { view = { ...to }; draw(); return; }
  const from = { ...view }, start = performance.now(), ms = 450;
  const step = now => {
    const t = Math.max(0, Math.min(1, (now - start) / ms)), e = 1 - (1 - t) ** 3;
    view = { k: from.k * (to.k / from.k) ** e, x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e };
    draw();
    if (t < 1) anim = requestAnimationFrame(step);
  };
  anim = requestAnimationFrame(step);
}
function buttonZoom(factor) {
  // Zoom toward the pin if there is one, so the buttons go where you're looking.
  const k = Math.max(1, Math.min(maxZoom(), view.k * factor));
  const at = exploring ? probe : !revealed && pin, focus = at && factor > 1 ? at : view;
  tween({ k, x: focus.x, y: focus.y });
}
$('in').onclick = () => buttonZoom(1.8);
$('out').onclick = () => buttonZoom(1 / 1.8);
$('fit').onclick = () => tween({ k: 1, x: 0, y: 0 });

const local = e => { const b = canvas.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; };
canvas.addEventListener('wheel', e => {
  // At full size, scrolling down has nothing to zoom out of, so let it scroll the page.
  if (!e.ctrlKey && e.deltaY > 0 && view.k <= 1) return;
  e.preventDefault(); stopTween();
  const px = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
  const p = local(e);
  zoomAt(p.x, p.y, Math.exp(-Math.max(-120, Math.min(120, px)) * (e.ctrlKey ? .012 : .004)));
}, { passive: false });

const touches = new Map();
let start = null, moved = false;
canvas.addEventListener('pointerdown', e => {
  if (e.button) return;
  stopTween();
  canvas.setPointerCapture(e.pointerId);
  const p = local(e);
  if (!touches.size) { start = p; moved = false; } else moved = true;
  touches.set(e.pointerId, p);
});
canvas.addEventListener('pointermove', e => {
  const old = touches.get(e.pointerId);
  if (!old) return;
  const p = local(e);
  if (touches.size === 1) {
    if (!moved && Math.hypot(p.x - start.x, p.y - start.y) < (e.pointerType === 'mouse' ? 4 : 10)) return;
    moved = true;
    canvas.classList.add('drag');
    view.x -= (p.x - old.x) / (R * view.k); view.y -= (p.y - old.y) / (R * view.k);
    clampView(); draw();
  } else if (touches.size === 2) {
    const other = [...touches].find(([id]) => id !== e.pointerId)[1];
    const was = Math.hypot(old.x - other.x, old.y - other.y), now = Math.hypot(p.x - other.x, p.y - other.y);
    const m0 = { x: (old.x + other.x) / 2, y: (old.y + other.y) / 2 }, m1 = { x: (p.x + other.x) / 2, y: (p.y + other.y) / 2 };
    view.x -= (m1.x - m0.x) / (R * view.k); view.y -= (m1.y - m0.y) / (R * view.k);
    zoomAt(m1.x, m1.y, now / (was || 1));
  }
  touches.set(e.pointerId, p);
});
function lift(e) {
  if (!touches.delete(e.pointerId)) return;
  if (touches.size) return;
  canvas.classList.remove('drag');
  if (e.type !== 'pointerup' || moved) return;
  const hit = exploring && labels.find(b => start.x >= b.left && start.x <= b.left + b.w && start.y >= b.y0 && start.y <= b.y1);
  if (hit) { // Go to the exact color of the label you tapped.
    $('bright').value = hit.n.v * 100;
    setPin({ x: hit.n.x, y: hit.n.y });
    const p = toScreen(hit.n);
    if (view.k > 1 && (p.x < 24 || p.x > W - 68 || p.y < 60 || p.y > H - 24)) tween({ k: view.k, x: hit.n.x, y: hit.n.y });
  } else setPin(toWheel(start.x, start.y));
}
canvas.addEventListener('pointerup', lift);
canvas.addEventListener('pointercancel', lift);

// Safari on a Mac reports trackpad pinches as gesture events instead of ctrl+wheel.
let pinch = 1;
canvas.addEventListener('gesturestart', e => { e.preventDefault(); pinch = e.scale; });
canvas.addEventListener('gesturechange', e => {
  e.preventDefault();
  if (touches.size) return; // iPhone pinches are handled by the pointer events above.
  const p = local(e); zoomAt(p.x, p.y, e.scale / pinch); pinch = e.scale;
});
canvas.addEventListener('gestureend', e => e.preventDefault());

const HUE_NAMES = ['red', 'red-orange', 'orange', 'yellow', 'yellow-green', 'green', 'teal', 'cyan', 'sky blue', 'blue', 'purple', 'magenta'];
canvas.addEventListener('keydown', e => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (dir && (exploring || !revealed)) {
    e.preventDefault();
    const p = (exploring ? probe : pin) || { x: view.x, y: view.y }, step = (e.shiftKey ? .1 : .03) / view.k;
    let x = p.x + dir[0] * step, y = p.y + dir[1] * step;
    const r = Math.hypot(x, y); if (r > 1) { x /= r; y /= r; }
    setPin({ x, y });
    const s = toScreen({ x, y });
    if (s.x < 30 || s.y < 30 || s.x > W - 30 || s.y > H - 30) { view.x = x; view.y = y; draw(); }
    const hue = HUE_NAMES[Math.round(mod(Math.atan2(y, x) / RAD + 90) / 30) % 12];
    $('pin-text').textContent = `Pin on ${hue}, ${Math.round(Math.hypot(x, y) * 100)}% strength` + (exploring ? `. Closest name: ${$('name').textContent}` : '');
  } else if (e.key === '+' || e.key === '=') buttonZoom(1.8);
  else if (e.key === '-') buttonZoom(1 / 1.8);
  else if (e.key === '0') $('fit').click();
  else if (e.key === 'Enter' && !e.repeat) { e.preventDefault(); if (!exploring && !$('go').disabled) $('go').click(); }
});

/* ---------- Feedback form ---------- */
$('feedback-form').onsubmit = async e => {
  e.preventDefault();
  const form = e.currentTarget, send = form.querySelector('button'), note = $('feedback-status');
  if (send.disabled || form.elements.botcheck.checked) return;
  note.className = '';
  if (!$('message').value.trim()) { note.textContent = 'Write a message first.'; return; }
  send.disabled = true; note.textContent = 'Sending…';
  try {
    const res = await fetch(form.action, { method: 'POST', headers: { Accept: 'application/json' }, body: new FormData(form) });
    if (!res.ok || !(await res.json()).success) throw new Error();
    form.reset(); count('feedback sent'); note.textContent = 'Thanks, your feedback was sent.';
  } catch {
    note.className = 'error'; note.textContent = 'Couldn’t send that. Your message is still here, so please try again.';
  } finally { send.disabled = false; }
};

deck = DECKS[store.get('deck')] ? store.get('deck') : 'xkcd';
$('deck').value = deck;
newGame();
if (location.hash === '#explore') explore(true);
