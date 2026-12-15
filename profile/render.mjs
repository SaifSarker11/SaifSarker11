// Draws every profile card as an animated SVG (light + dark), then writes README.md and a local preview page.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import * as SI from 'simple-icons';
import subsetFont from 'subset-font';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (...a) => path.join(ROOT, ...a);
const cfg = JSON.parse(fs.readFileSync(P('profile/config.json'), 'utf8'));
const dataFile = P('profile/data/github.json');
const real = fs.existsSync(dataFile) ? JSON.parse(fs.readFileSync(dataFile, 'utf8')) : null;
const FONT_DIR = P('node_modules/@fontsource/jetbrains-mono/files');
const FONT = {
  400: fs.readFileSync(path.join(FONT_DIR, 'jetbrains-mono-latin-400-normal.woff')),
  700: fs.readFileSync(path.join(FONT_DIR, 'jetbrains-mono-latin-700-normal.woff')),
};

/* ---------- palette ---------- */
const THEMES = {
  dark: {
    card: '#140A0B', border: '#2E1A1C', text: '#FBF3EC', sub: '#A98F8B', tile: '#1B0E0F', glint: '#FFD6D3',
    lv: ['#24100F', '#5A0D12', '#9A1218', '#E1141A', '#FF5A5E'],
  },
  light: {
    card: '#FBF3EC', border: '#EAD3CC', text: '#1E0B0C', sub: '#7A5E5A', tile: '#F6EBE4', glint: '#FF8F88',
    lv: ['#F1E2DD', '#F7C6BF', '#F08A80', '#E1141A', '#9A0B10'],
  },
};
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => {
  const A = hex(a), B = hex(b);
  return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
};
const shades7 = (lv) => Array.from({ length: 7 }, (_, i) => {
  const pos = (i / 6) * 4, lo = Math.floor(pos), hi = Math.min(4, lo + 1);
  return mix(lv[lo], lv[hi], pos - lo);
});

/* ---------- utils ---------- */
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const rng = (seed) => {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const seedOf = (s) => [...s].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) | 0, 7);
const wrap = (s, max) => {
  const out = []; let line = '';
  for (const w of s.split(/\s+/)) {
    if ((line + ' ' + w).trim().length > max) { out.push(line); line = w; } else line = (line + ' ' + w).trim();
  }
  if (line) out.push(line);
  return out;
};
const fmt = (n) => (n >= 10000 ? (n / 1000).toFixed(0) + 'k' : n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const shortDate = (iso) => { const d = new Date(iso + 'T00:00:00Z'); return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
const longDate = (iso) => `${shortDate(iso)}, ${iso.slice(0, 4)}`;

/* ---------- card builder ---------- */
class Card {
  constructor(w, h, theme, dur = 12) {
    Object.assign(this, { w, h, theme, dur, t: THEMES[theme], parts: [], chars: new Set(' '), bold: false, reg: false });
  }
  add(s) { this.parts.push(s); }
  text(x, y, s, o = {}) {
    const { size = 16, bold = false, fill = this.t.text, anchor = 'start', cls = '', style = '' } = o;
    for (const ch of s) this.chars.add(ch);
    bold ? (this.bold = true) : (this.reg = true);
    this.parts.push(
      `<text x="${x}" y="${y}" font-size="${size}"${bold ? ' font-weight="700"' : ''} fill="${fill}"` +
      `${anchor !== 'start' ? ` text-anchor="${anchor}"` : ''}${cls ? ` class="${cls}"` : ''}${style ? ` style="${style}"` : ''}>${esc(s)}</text>`,
    );
  }
  sq(x, y, s, lv, o = {}) {
    const { cls = '', delay, rx = 3, shade } = o;
    const c = (shade != null ? `s${shade}` : `l${lv}`) + (cls ? ' ' + cls : '');
    this.parts.push(`<rect class="${c}" x="${x}" y="${y}" width="${s}" height="${s}" rx="${rx}"${delay != null ? ` style="animation-delay:${delay.toFixed(2)}s"` : ''}/>`);
  }
  sample(label = 'Sample data') {
    const w = label.length * 7.2 + 20, x = this.w - 40 - w, y = 26;
    this.parts.push(`<rect x="${x}" y="${y}" width="${w}" height="24" rx="4" fill="none" stroke="${this.t.lv[3]}"/>`);
    this.text(x + w / 2, y + 16, label, { size: 12, anchor: 'middle', fill: this.t.lv[3] });
  }
  async svg() {
    const { t, dur: D } = this;
    const sh = shades7(t.lv);
    const text = [...this.chars].join('');
    const faces = [];
    for (const [wt, used] of [[400, this.reg], [700, this.bold]]) {
      if (!used) continue;
      const buf = await subsetFont(FONT[wt], text, { targetFormat: 'woff2' });
      faces.push(`@font-face{font-family:JB;font-weight:${wt};src:url(data:font/woff2;base64,${buf.toString('base64')}) format('woff2')}`);
    }
    const css = `${faces.join('')}
text{font-family:JB,'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace}
${t.lv.map((c, i) => `.l${i}{fill:${c}}`).join('')}${sh.map((c, i) => `.s${i}{fill:${c}}`).join('')}
.b{fill:${t.card};stroke:${t.border}}
.p,.f,.dr,.fl,.gr,.lt,.ty{animation-duration:${D}s;animation-iteration-count:infinite;animation-fill-mode:both;transform-box:fill-box;transform-origin:center}
.n{animation:light ${D}s infinite both,glint ${D}s infinite both;transform-box:fill-box;transform-origin:center}
.p{animation-name:pop}.f{animation-name:fade}.dr{animation-name:drop}.fl{animation-name:flip}.gr{animation-name:grow;transform-origin:top}.lt{animation-name:light}.ty{animation-name:light}
@keyframes pop{0%{opacity:0;transform:scale(.2)}3%{opacity:1;transform:scale(1.12)}4.5%{opacity:1;transform:scale(1)}88%{opacity:1;transform:scale(1)}94%,100%{opacity:0;transform:scale(.2)}}
@keyframes fade{0%{opacity:0;transform:translateY(8px)}4%{opacity:1;transform:none}88%{opacity:1;transform:none}94%,100%{opacity:0;transform:translateY(-4px)}}
@keyframes drop{0%{opacity:0;transform:translateY(-60px)}4%{opacity:1;transform:translateY(0)}88%{opacity:1;transform:translateY(0)}94%,100%{opacity:0;transform:translateY(0)}}
@keyframes flip{0%{opacity:0;transform:scaleX(0)}4%{opacity:1;transform:scaleX(1)}88%{opacity:1;transform:scaleX(1)}94%,100%{opacity:0;transform:scaleX(0)}}
@keyframes grow{0%{opacity:1;transform:scaleY(0)}25%{opacity:1;transform:scaleY(1)}88%{opacity:1;transform:scaleY(1)}94%{opacity:0;transform:scaleY(1)}100%{opacity:0;transform:scaleY(0)}}
@keyframes light{0%{opacity:0}3%{opacity:1}88%{opacity:1}94%,100%{opacity:0}}
@keyframes glint{0%{fill:${t.lv[4]}}1.5%{fill:${t.glint}}4%,100%{fill:${t.lv[4]}}}
@media (prefers-reduced-motion:reduce){.p,.f,.dr,.fl,.gr,.lt,.ty,.n{animation:none!important}}`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}" role="img">
<style>${css}</style>
<rect class="b" x=".5" y=".5" width="${this.w - 1}" height="${this.h - 1}" rx="18"/>
${this.parts.join('\n')}
</svg>`;
  }
}

/* ---------- icons ---------- */
function icon(card, key, label, cx, cy, size, fill) {
  const ic = key && SI[key];
  if (ic) {
    const k = size / 24;
    card.add(`<path d="${ic.path}" fill="${fill}" transform="translate(${cx - size / 2} ${cy - size / 2}) scale(${k})"/>`);
    return;
  }
  const mono = label === 'LinkedIn' ? 'in' : label.replace(/[^A-Za-z0-9]/g, '').slice(0, 2);
  card.add(`<rect x="${cx - size / 2}" y="${cy - size / 2}" width="${size}" height="${size}" rx="${size / 8}" fill="none" stroke="${fill}" stroke-width="3"/>`);
  card.text(cx, cy + size * 0.18, mono, { size: size * 0.5, bold: true, anchor: 'middle', fill });
}

/* ---------- data ---------- */
function sampleCalendar() {
  const r = rng(seedOf(cfg.username));
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  const start = new Date(end); start.setUTCDate(start.getUTCDate() - 52 * 7 - end.getUTCDay());
  const weeks = []; let days = [];
  for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
    const wk = d.getUTCDay() === 0 || d.getUTCDay() === 6;
    const base = r() < (wk ? 0.55 : 0.28) ? 0 : Math.floor(r() * r() * 9) + 1;
    days.push({ date: d.toISOString().slice(0, 10), count: base });
    if (d.getUTCDay() === 6) { weeks.push({ days }); days = []; }
  }
  if (days.length) weeks.push({ days });
  const flat = weeks.flatMap((w) => w.days);
  return { total: flat.reduce((s, d) => s + d.count, 0), weeks };
}
const SAMPLE = {
  commits: 842, prs: 37, issues: 12, stars: 64, repos: 18,
  languages: [{ name: 'C++', size: 38 }, { name: 'Python', size: 27 }, { name: 'Java', size: 17 }, { name: 'JavaScript', size: 11 }, { name: 'Other', size: 7 }],
  calendar: sampleCalendar(),
};
const D = real || SAMPLE;
const isSample = !real;

function streaks(weeks) {
  const days = weeks.flatMap((w) => w.days);
  let best = { len: 0, s: 0, e: -1 }, cur = null;
  days.forEach((d, i) => {
    if (d.count > 0) { if (!cur) cur = { s: i, len: 0 }; cur.len++; if (cur.len > best.len) best = { len: cur.len, s: cur.s, e: i }; } else cur = null;
  });
  let i = days.length - 1;
  if (i >= 0 && days[i].count === 0) i--;
  let c = 0, e = i;
  while (i >= 0 && days[i].count > 0) { c++; i--; }
  return { days, best, current: { len: c, s: i + 1, e } };
}

/* ---------- header pieces ---------- */
const FONT5 = {
  A: '01110 10001 10001 11111 10001 10001 10001', B: '11110 10001 10001 11110 10001 10001 11110',
  C: '01110 10001 10000 10000 10000 10001 01110', D: '11110 10001 10001 10001 10001 10001 11110',
  E: '11111 10000 10000 11110 10000 10000 11111', F: '11111 10000 10000 11110 10000 10000 10000',
  G: '01110 10001 10000 10111 10001 10001 01111', H: '10001 10001 10001 11111 10001 10001 10001',
  I: '01110 00100 00100 00100 00100 00100 01110', J: '00111 00010 00010 00010 00010 10010 01100',
  K: '10001 10010 10100 11000 10100 10010 10001', L: '10000 10000 10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10101 10001 10001 10001', N: '10001 11001 10101 10011 10001 10001 10001',
  O: '01110 10001 10001 10001 10001 10001 01110', P: '11110 10001 10001 11110 10000 10000 10000',
  Q: '01110 10001 10001 10001 10101 10010 01101', R: '11110 10001 10001 11110 10100 10010 10001',
  S: '01111 10000 10000 01110 00001 00001 11110', T: '11111 00100 00100 00100 00100 00100 00100',
  U: '10001 10001 10001 10001 10001 10001 01110', V: '10001 10001 10001 10001 10001 01010 00100',
  W: '10001 10001 10001 10101 10101 10101 01010', X: '10001 10001 01010 00100 01010 10001 10001',
  Y: '10001 10001 01010 00100 00100 00100 00100', Z: '11111 00001 00010 00100 01000 10000 11111',
  0: '01110 10001 10011 10101 11001 10001 01110', 1: '00100 01100 00100 00100 00100 00100 01110',
  2: '01110 10001 00001 00010 00100 01000 11111', 3: '11110 00001 00001 01110 00001 00001 11110',
  4: '00010 00110 01010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 00001 10001 01110',
  6: '00110 01000 10000 11110 10001 10001 01110', 7: '11111 00001 00010 00100 01000 01000 01000',
  8: '01110 10001 10001 01110 10001 10001 01110', 9: '01110 10001 10001 01111 00001 00010 01100',
  '-': '00000 00000 00000 11111 00000 00000 00000', '_': '00000 00000 00000 00000 00000 00000 11111',
  '.': '00000 00000 00000 00000 00000 01100 01100', ' ': '00000 00000 00000 00000 00000 00000 00000',
};
function nameCells(name, cols) {
  const lines = name.split(/\s+/).filter(Boolean).map((w) => [...w.toUpperCase()].slice(0, 8));
  const cells = [];
  lines.forEach((chars, li) => {
    const total = chars.length * 6 - 1, start = Math.floor((cols - total) / 2);
    chars.forEach((ch, ci) => (FONT5[ch] || FONT5[' ']).split(' ').forEach((row, r) =>
      [...row].forEach((v, c) => { if (v === '1') cells.push({ col: start + ci * 6 + c, row: li * 8 + r, line: li }); })));
  });
  return { cells, rows: Math.max(7, lines.length * 8 - 1) };
}

// 40x40 face map: null = background, else 0..1 brightness
async function faceMap() {
  const f = P(cfg.avatar || 'profile/avatar.jpg');
  const N = 40;
  if (!fs.existsSync(f)) {
    const t = Array(N * N).fill(null);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
      const head = ((c - 19.5) / 9.5) ** 2 + ((r - 15) / 11.5) ** 2 <= 1;
      const shoulders = ((c - 19.5) / 18) ** 2 + ((r - 41) / 13) ** 2 <= 1;
      const neck = c >= 16 && c <= 23 && r >= 24 && r <= 32;
      let v = null;
      if (shoulders) v = 0.35 + 0.25 * Math.abs(c - 19.5) / 18;
      if (neck) v = 0.6;
      if (head) v = r < 8 || (r < 11 && (c < 13 || c > 26)) ? 0.12 : 0.85 - 0.1 * (c > 19 ? 1 : 0);
      if (head && r === 15 && (c === 16 || c === 23)) v = 0.1;
      if (head && r === 21 && c >= 17 && c <= 22) v = 0.4;
      t[r * N + c] = v;
    }
    return { t, placeholder: true };
  }
  const rot = await sharp(f).rotate().toBuffer();
  const m = await sharp(rot).metadata();
  const pxc = cfg.crop?.px;
  const side = pxc ? pxc.size : Math.round(Math.min(m.width, m.height) * (cfg.crop?.size ?? 0.85));
  const left = pxc ? pxc.left : Math.max(0, Math.min(m.width - side, Math.round(m.width * (cfg.crop?.x ?? 0.5) - side / 2)));
  const top = pxc ? pxc.top : Math.max(0, Math.min(m.height - side, Math.round(m.height * (cfg.crop?.y ?? 0.4) - side / 2)));
  const { data } = await sharp(rot).extract({ left, top, width: side, height: side }).resize(N, N, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const px = (i) => [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
  const edge = [];
  for (let i = 0; i < N; i++) edge.push(i, (N - 1) * N + i, i * N, i * N + N - 1);
  const bg = [0, 1, 2].map((k) => edge.reduce((s, i) => s + px(i)[k], 0) / edge.length);
  const dist = (i) => Math.hypot(...px(i).map((v, k) => v - bg[k]));
  const isBg = Array(N * N).fill(false), stack = [];
  if (cfg.crop?.circle) {
    for (let i = 0; i < N * N; i++) isBg[i] = Math.hypot((i % N) - 19.5, Math.floor(i / N) - 19.5) > 20.2;
  } else edge.forEach((i) => { if (dist(i) < 60 && !isBg[i]) { isBg[i] = true; stack.push(i); } });
  while (stack.length) {
    const i = stack.pop(), r = Math.floor(i / N), c = i % N;
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const rr = r + dr, cc = c + dc;
      if (rr < 0 || cc < 0 || rr >= N || cc >= N) continue;
      const j = rr * N + cc;
      if (!isBg[j] && dist(j) < 60) { isBg[j] = true; stack.push(j); }
    }
  }
  const lum = (i) => 0.299 * px(i)[0] + 0.587 * px(i)[1] + 0.114 * px(i)[2];
  const fg = [...Array(N * N).keys()].filter((i) => !isBg[i]).map(lum).sort((a, b) => a - b);
  const lo = fg[Math.floor(fg.length * 0.05)] ?? 0, hi = fg[Math.floor(fg.length * 0.95)] ?? 255;
  const t = Array.from({ length: N * N }, (_, i) => (isBg[i] ? null : Math.max(0, Math.min(1, (lum(i) - lo) / Math.max(1, hi - lo)))));
  return { t, placeholder: false };
}

/* ---------- cards ---------- */
const cards = {};

function header(theme, face) {
  const c = new Card(1280, 420, theme, 14), t = c.t;
  const N = 40, pitch = 9, px0 = 48, py0 = 30;
  for (let r = 0; r < N; r++) for (let col = 0; col < N; col++) {
    const v = face.t[r * N + col];
    let shade = 0;
    if (v != null) shade = theme === 'dark' ? 1 + Math.round(v * 5) : 1 + Math.round((1 - v) * 5);
    const x = px0 + col * pitch, y = py0 + r * pitch;
    if (shade === 0) c.sq(x, y, 8, 0, { rx: 2 });
    else c.sq(x, y, 8, 0, { shade, rx: 2, cls: 'p', delay: 0.3 + r * 0.028 + col * 0.012 });
  }
  if (face.placeholder) c.text(px0, 410, 'Placeholder photo. Add profile/avatar.jpg', { size: 12, fill: t.sub });

  const cols = 49, gp = 15, gs = 12, gx = 478, gy = 66;
  const rand = rng(seedOf(cfg.username + 'grid'));
  const { cells: name, rows } = nameCells(cfg.name, cols);
  c.text(gx, 46, `~/${cfg.username} $ whoami`, { size: 16, fill: t.sub, cls: 'f', style: 'animation-delay:.2s' });
  for (let r = 0; r < rows; r++) for (let col = 0; col < cols; col++) {
    const q = rand(), lv = q < 0.55 ? 0 : q < 0.92 ? 1 : 2;
    c.sq(gx + col * gp, gy + r * gp, gs, lv, { cls: 'p', delay: 0.15 + col * 0.02 + r * 0.01 });
  }
  for (const { col, row, line } of name) {
    const d1 = 1.4 + line * 2.4 + col * 0.06, d2 = 7.6 + col * 0.04;
    c.sq(gx + col * gp, gy + row * gp, gs, 4, { cls: 'n', delay: undefined }); // delay set below
    c.parts[c.parts.length - 1] = c.parts[c.parts.length - 1].replace('/>', ` style="animation-delay:${d1.toFixed(2)}s,${d2.toFixed(2)}s"/>`);
  }
  const wrapMax = Math.floor(760 / (0.6 * 20));
  wrap(cfg.role, wrapMax).forEach((ln, i) => c.text(gx, gy + rows * gp + 40 + i * 28, ln, { size: 20, cls: 'f', style: 'animation-delay:6.4s' }));
  const ly = gy + rows * gp + 40 + wrap(cfg.role, wrapMax).length * 28 + 20;
  c.sq(gx, ly - 11, 12, 3, { cls: 'p', delay: 6.7, rx: 2 });
  c.text(gx + 22, ly, `${cfg.location}   @${cfg.username}`, { size: 16, fill: t.sub, cls: 'f', style: 'animation-delay:6.7s' });
  return c;
}

function about(theme) {
  const rows = cfg.about, pitch = 62, y0 = 118;
  const c = new Card(1280, y0 + rows.length * pitch + 6, theme, 12), t = c.t;
  [3, 1, 1].forEach((lv, i) => c.sq(40 + i * 22, 34, 14, lv, { rx: 3 }));
  c.text(124, 47, 'git log --graph --oneline', { size: 18, bold: true, fill: t.sub });
  c.add(`<rect class="l2 gr" x="69" y="${y0}" width="2" height="${(rows.length - 1) * pitch}" style="animation-delay:.3s"/>`);
  rows.forEach((r, i) => {
    const y = y0 + i * pitch, d = 0.4 + i * 0.9;
    const hash = crypto.createHash('sha1').update(r.msg + r.when).digest('hex').slice(0, 7);
    c.sq(63, y - 7, 14, i === 0 ? 4 : 3, { cls: 'p', delay: d, rx: 3 });
    let x = 100;
    c.text(x, y + 6, hash, { size: 18, fill: t.lv[3], cls: 'f', style: `animation-delay:${(d + 0.1).toFixed(2)}s` });
    x += 7 * 10.8 + 18;
    if (i === 0) {
      c.text(x, y + 6, '(HEAD -> main)', { size: 18, bold: true, fill: t.lv[4], cls: 'f', style: `animation-delay:${(d + 0.15).toFixed(2)}s` });
      x += 14 * 10.8 + 18;
    }
    c.text(x, y + 6, r.msg, { size: 18, cls: 'f', style: `animation-delay:${(d + 0.2).toFixed(2)}s` });
    c.text(1240, y + 6, r.when, { size: 15, fill: t.sub, anchor: 'end', cls: 'f', style: `animation-delay:${(d + 0.3).toFixed(2)}s` });
  });
  return c;
}

function stack(theme) {
  const items = cfg.stack, per = 8, gap = 16, tw = (1200 - gap * (per - 1)) / per, th = 120;
  const rows = Math.ceil(items.length / per);
  const c = new Card(1280, 92 + rows * (th + gap) - gap + 40, theme, 12), t = c.t;
  c.text(40, 54, 'stack', { size: 24, bold: true });
  items.forEach((it, i) => {
    const col = i % per, row = Math.floor(i / per), x = 40 + col * (tw + gap), y = 92 + row * (th + gap);
    c.add(`<g class="fl" style="animation-delay:${(0.2 + i * 0.12).toFixed(2)}s">`);
    c.add(`<rect x="${x}" y="${y}" width="${tw}" height="${th}" rx="10" fill="${t.tile}" stroke="${t.border}"/>`);
    icon(c, it.icon, it.name, x + tw / 2, y + 46, 44, t.text);
    c.text(x + tw / 2, y + 100, it.name, { size: 15, anchor: 'middle', fill: t.sub });
    c.add('</g>');
  });
  return c;
}

function stats(theme) {
  const c = new Card(630, 420, theme, 12), t = c.t;
  c.text(40, 54, 'stats', { size: 24, bold: true });
  if (isSample) c.sample();
  const items = [['commits', D.commits], ['PRs', D.prs], ['issues', D.issues], ['stars', D.stars], ['repos', D.repos]];
  const base = 340, bh = 15, bg = 3, maxB = 12;
  items.forEach(([label, v], i) => {
    const n = v > 0 ? Math.max(1, Math.min(maxB, Math.round((Math.log10(v + 1) / 4) * maxB))) : 0;
    const x = 40 + i * 110 + 25, d0 = 0.2 + i * 0.25;
    for (let k = 0; k < n; k++) {
      const lv = k === n - 1 ? 4 : Math.min(3, 1 + Math.floor((k * 3) / Math.max(n - 1, 1)));
      c.add(`<rect class="l${lv} dr" x="${x}" y="${base - (k + 1) * bh - k * bg}" width="60" height="${bh}" rx="3" style="animation-delay:${(d0 + k * 0.08).toFixed(2)}s"/>`);
    }
    const topY = base - n * (bh + bg) - 12;
    c.text(x + 30, topY, fmt(v), { size: 22, bold: true, anchor: 'middle', cls: 'f', style: `animation-delay:${(d0 + n * 0.08 + 0.2).toFixed(2)}s` });
    c.text(x + 30, base + 32, label, { size: 14, anchor: 'middle', fill: t.sub, cls: 'f', style: `animation-delay:${d0.toFixed(2)}s` });
  });
  c.add(`<rect class="l0" x="40" y="${base + 6}" width="550" height="2" rx="1"/>`);
  return c;
}

function languages(theme) {
  const c = new Card(630, 420, theme, 12), t = c.t;
  c.text(40, 54, 'languages', { size: 24, bold: true });
  if (isSample) c.sample();
  let langs = D.languages.filter((l) => l.name !== 'Other');
  const total = D.languages.reduce((s, l) => s + l.size, 0) || 1;
  const top = langs.slice(0, 4).map((l) => ({ name: l.name, pct: (l.size / total) * 100 }));
  const topSum = top.reduce((s, l) => s + l.pct, 0);
  const groups = [...top, { name: 'Other', pct: Math.max(0, 100 - topSum) }];
  // largest remainder so the 100 squares add up exactly
  const raw = groups.map((g) => g.pct), floor = raw.map(Math.floor);
  let left = 100 - floor.reduce((a, b) => a + b, 0);
  raw.map((v, i) => [v - Math.floor(v), i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left-- > 0) floor[i]++; });
  const lvOf = (gi) => (gi === groups.length - 1 ? 0 : 4 - gi);
  let idx = 0;
  groups.forEach((g, gi) => { for (let k = 0; k < floor[gi]; k++, idx++) {
    const r = Math.floor(idx / 10), col = idx % 10;
    c.sq(40 + col * 30, 84 + r * 30, 26, lvOf(gi), { cls: 'p', delay: 0.2 + idx * 0.045, rx: 4 });
  } });
  for (; idx < 100; idx++) c.sq(40 + (idx % 10) * 30, 84 + Math.floor(idx / 10) * 30, 26, 0, { rx: 4 });
  groups.forEach((g, gi) => {
    const y = 130 + gi * 46;
    c.sq(372, y - 14, 18, lvOf(gi), { cls: 'f', rx: 3, delay: 0.4 + gi * 0.3 });
    c.text(402, y, g.name, { size: 16, cls: 'f', style: `animation-delay:${(0.4 + gi * 0.3).toFixed(2)}s` });
    c.text(590, y, g.pct.toFixed(1) + '%', { size: 16, bold: true, anchor: 'end', fill: t.sub, cls: 'f', style: `animation-delay:${(0.4 + gi * 0.3).toFixed(2)}s` });
  });
  c.text(372, 372, '1 square = 1% of code', { size: 13, fill: t.sub });
  return c;
}

function streak(theme) {
  const weeks = D.calendar.weeks, { days, best, current } = streaks(weeks);
  const c = new Card(1280, 372, theme, 13), t = c.t;
  c.text(40, 54, 'contributions', { size: 24, bold: true });
  if (isSample) c.sample();
  const x0 = 40, y0 = 112, pitch = 16, cs = 13;
  const counts = days.filter((d) => d.count > 0).map((d) => d.count).sort((a, b) => a - b);
  const q = (p) => counts[Math.min(counts.length - 1, Math.floor(counts.length * p))] || 1;
  const th = [q(0.25), q(0.5), q(0.75)];
  const lvOf = (n) => (n === 0 ? 0 : n <= th[0] ? 1 : n <= th[1] ? 2 : n <= th[2] ? 3 : 4);
  const pos = new Map();
  let lastMonth = -1;
  weeks.forEach((w, wi) => {
    w.days.forEach((d) => {
      const row = new Date(d.date + 'T00:00:00Z').getUTCDay();
      const x = x0 + wi * pitch, y = y0 + row * pitch;
      pos.set(d.date, { x, y });
      c.sq(x, y, cs, lvOf(d.count), { cls: 'p', delay: 0.2 + wi * 0.03 + row * 0.01, rx: 2 });
    });
    const m = new Date(w.days[0].date + 'T00:00:00Z').getUTCMonth();
    if (m !== lastMonth && wi < weeks.length - 2) { c.text(x0 + wi * pitch, 98, MONTHS[m], { size: 12, fill: t.sub }); lastMonth = m; }
  });
  for (let i = best.s; i <= best.e && best.len > 0; i++) {
    const p = pos.get(days[i].date), k = i - best.s;
    c.add(`<rect class="l4 n" x="${p.x}" y="${p.y}" width="${cs}" height="${cs}" rx="2" style="animation-delay:${(2.6 + k * 0.06).toFixed(2)}s,${(2.6 + best.len * 0.06 + 0.4 + k * 0.03).toFixed(2)}s"/>`);
  }
  const gy = y0 + 7 * pitch + 26;
  c.text(x0, gy, best.len ? `longest streak lights up: ${best.len} days` : 'no streak yet', { size: 14, fill: t.lv[3], cls: 'f', style: 'animation-delay:2.6s' });
  const lx = x0 + weeks.length * pitch;
  c.text(lx - 124, gy, 'less', { size: 12, fill: t.sub, anchor: 'end' });
  [0, 1, 2, 3, 4].forEach((lv, i) => c.sq(lx - 116 + i * 16, gy - 11, cs, lv, { rx: 2 }));
  c.text(lx, gy, 'more', { size: 12, fill: t.sub, anchor: 'end' });

  const sx = 940;
  const stat = (y, label, big, unit, sub, delay) => {
    c.text(sx, y, label, { size: 14, fill: t.sub, cls: 'f', style: `animation-delay:${delay}s` });
    c.text(sx, y + 40, big, { size: 36, bold: true, cls: 'f', style: `animation-delay:${delay + 0.1}s` });
    c.text(sx + big.length * 21.6 + 10, y + 40, unit, { size: 16, fill: t.sub, cls: 'f', style: `animation-delay:${delay + 0.1}s` });
    c.text(sx, y + 64, sub, { size: 13, fill: t.sub, cls: 'f', style: `animation-delay:${delay + 0.2}s` });
  };
  const yr = days.length ? `${shortDate(days[0].date)} - ${shortDate(days[days.length - 1].date)}` : '';
  stat(96, 'total contributions', fmt(D.calendar.total), '', yr, 0.6);
  stat(188, 'current streak', String(current.len), 'days', current.len ? `${shortDate(days[current.s].date)} - ${shortDate(days[current.e].date)}` : 'start one today', 1.0);
  stat(280, 'longest streak', String(best.len), 'days', best.len ? `${shortDate(days[best.s].date)} - ${shortDate(days[best.e].date)}` : 'none yet', 1.4);
  return c;
}

function projectsHead(theme) {
  const c = new Card(1280, 96, theme, 12), t = c.t;
  c.text(40, 58, 'projects', { size: 28, bold: true, cls: 'f' });
  c.text(200, 58, 'open a card to open the repo', { size: 16, fill: t.sub, cls: 'f', style: 'animation-delay:.3s' });
  const r = rng(seedOf('ph'));
  for (let i = 0; i < 14; i++) c.sq(1040 + i * 16, 42 + (i % 2) * 0, 13, [1, 2, 3, 4][Math.floor(r() * 4)], { cls: 'p', delay: 0.2 + i * 0.07, rx: 2 });
  return c;
}

function project(theme, p, i) {
  const c = new Card(630, 190, theme, 12), t = c.t;
  [4, 3, 2].forEach((lv, k) => c.sq(540 + k * 18, 30, 13, lv, { cls: 'p', delay: 0.2 + i * 0.1 + k * 0.1, rx: 2 }));
  const nm = p.name.length > 34 ? p.name.slice(0, 33) + '.' : p.name;
  c.text(40, 56, nm, { size: 22, bold: true, cls: 'f', style: `animation-delay:${0.1 + i * 0.1}s` });
  wrap(p.desc, 60).slice(0, 2).forEach((ln, k) => c.text(40, 94 + k * 22, ln, { size: 15, fill: t.text, cls: 'f', style: `animation-delay:${(0.35 + i * 0.1 + k * 0.1).toFixed(2)}s` }));
  const by = 158, d = 0.7 + i * 0.1;
  let x = 40;
  if (p.language) {
    const lvL = 1 + (seedOf(p.language) >>> 0) % 4;
    c.sq(40, by - 11, 12, lvL, { cls: 'p', delay: d, rx: 2 });
    c.text(60, by, p.language, { size: 14, fill: t.sub, cls: 'f', style: `animation-delay:${d}s` });
    x = 60 + p.language.length * 8.4 + 22;
  }
  (p.tags || []).forEach((tag, k) => {
    const w = tag.length * 7.8 + 20;
    if (x + w > 600) return;
    c.add(`<rect x="${x.toFixed(1)}" y="${by - 18}" width="${w.toFixed(1)}" height="26" rx="4" fill="none" stroke="${t.border}" class="f" style="animation-delay:${(d + 0.1 + k * 0.1).toFixed(2)}s"/>`);
    c.text(x + w / 2, by, tag, { size: 13, anchor: 'middle', fill: t.sub, cls: 'f', style: `animation-delay:${(d + 0.1 + k * 0.1).toFixed(2)}s` });
    x += w + 10;
  });
  return c;
}

function linkBtn(theme, l, i) {
  const c = new Card(300, 96, theme, 12), t = c.t;
  icon(c, l.icon, l.label, 52, 48, 32, t.text);
  c.text(92, 56, l.label, { size: 20, bold: true, cls: 'f', style: `animation-delay:${0.2 + i * 0.1}s` });
  [2, 3, 4].forEach((lv, k) => c.sq(240 + k * 16, 42, 12, lv, { cls: 'p', delay: 0.3 + i * 0.1 + k * 0.1, rx: 2 }));
  return c;
}

function footer(theme) {
  const c = new Card(1280, 170, theme, 12), t = c.t;
  const cmd = 'git push origin main';
  c.text(40, 58, '$', { size: 22, bold: true, fill: t.lv[3] });
  [...cmd].forEach((ch, i) => { if (ch !== ' ') c.text(40 + 26 + i * 13.2, 58, ch, { size: 22, cls: 'ty', style: `animation-delay:${(0.3 + i * 0.06).toFixed(2)}s` }); });
  const n = 48, pitch = 25;
  for (let i = 0; i < n; i++) {
    c.sq(40 + i * pitch, 86, 20, 0, { rx: 3 });
    c.sq(40 + i * pitch, 86, 20, Math.min(4, 1 + Math.floor((i / n) * 4.99)), { cls: 'p', delay: 1.9 + i * 0.045, rx: 3 });
  }
  c.text(40, 146, 'Everything up-to-date', { size: 20, bold: true, fill: t.lv[4 - (theme === 'dark' ? 0 : 1)], cls: 'f', style: 'animation-delay:4.4s' });
  return c;
}

/* ---------- build ---------- */
const face = await faceMap();
const out = P('profile/cards');
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const defs = [
  ['header', (t) => header(t, face), `${cfg.name} - ${cfg.role}`],
  ['about', about, 'git log of what I am working on'],
  ['stack', stack, 'Tools I use'],
  ['stats', stats, 'GitHub stats as towers of blocks'],
  ['languages', languages, 'Language breakdown, one square per percent'],
  ['streak', streak, 'Contribution graph and streaks'],
  ['projects', projectsHead, 'Projects'],
  ...cfg.projects.map((p, i) => [`project-${i + 1}`, (t) => project(t, p, i), `${p.name}: ${p.desc}`]),
  ...cfg.links.map((l, i) => [`link-${i + 1}`, (t) => linkBtn(t, l, i), l.label]),
  ['footer', footer, 'git push origin main, everything up-to-date'],
];
for (const [name, fn] of defs) for (const theme of ['light', 'dark']) {
  const svg = await (fn(theme)).svg();
  fs.writeFileSync(path.join(out, `${name}-${theme}.svg`), svg);
}

/* ---------- README + preview ---------- */
const pic = (name, alt, width, href) => {
  const im = `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img src="profile/cards/${name}-light.svg" alt="${esc(alt)}" width="${width}"></picture>`;
  return href ? `<a href="${esc(href)}">${im}</a>` : im;
};
const d = Object.fromEntries(defs.map(([n, , a]) => [n, a]));
const layout = [
  [['header', '100%']], [['about', '100%']], [['stack', '100%']],
  [['stats', '49%'], ['languages', '49%']], [['streak', '100%']], [['projects', '100%']],
  [['project-1', '49%', cfg.projects[0]?.url], ['project-2', '49%', cfg.projects[1]?.url]],
  [['project-3', '49%', cfg.projects[2]?.url], ['project-4', '49%', cfg.projects[3]?.url]],
  cfg.links.map((l, i) => [`link-${i + 1}`, '23%', l.url]),
  [['footer', '100%']],
].filter((r) => r.every(([n]) => d[n]));
const readme = `<div align="center">\n\n${layout.map((row) => row.map(([n, w, href]) => pic(n, d[n], w, href)).join('\n')).join('\n\n')}\n\n</div>\n`;
fs.writeFileSync(P('README.md'), readme);

const previewImgs = (theme) => layout.map((row) => `<div class="row">${row.map(([n, w, href]) => {
  const im = `<img src="../cards/${n}-${theme}.svg" alt="${esc(d[n])}" style="width:${w}">`;
  return href ? `<a href="${esc(href)}">${im}</a>` : im;
}).join('')}</div>`).join('\n');
fs.mkdirSync(P('profile/preview'), { recursive: true });
fs.writeFileSync(P('profile/preview/index.html'), `<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>body{margin:0;font:14px system-ui,sans-serif}section{padding:32px 0}.light{background:#fff;color:#1f2328}.dark{background:#0d1117;color:#e6edf3}
h2{width:888px;margin:0 auto 16px;font-size:14px;font-weight:600}.wrap{width:888px;margin:0 auto;text-align:center}.row{margin-bottom:8px;font-size:0}.row img{vertical-align:top;margin:0 .5%}.row a{display:contents}</style>
<section class="light"><h2>Light mode, 888px README width</h2><div class="wrap">${previewImgs('light')}</div></section>
<section class="dark"><h2>Dark mode, 888px README width</h2><div class="wrap">${previewImgs('dark')}</div></section>`);

const sizes = fs.readdirSync(out).map((f) => fs.statSync(path.join(out, f)).size);
console.log(`Rendered ${sizes.length} SVGs (${(sizes.reduce((a, b) => a + b, 0) / 1024).toFixed(0)} KB, largest ${(Math.max(...sizes) / 1024).toFixed(0)} KB). Data: ${isSample ? 'sample' : 'live'}.`);
