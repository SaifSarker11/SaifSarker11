import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';
import * as icons from 'simple-icons';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(join(root, 'profile/config.json'), 'utf8'));

// ---------- data (real if fetched, clearly-labelled sample otherwise) ----------
function seededRandom(seed) {
  let s = seed;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function sampleData() {
  const rand = seededRandom(20261215);
  const days = [];
  const end = new Date(); end.setUTCHours(0, 0, 0, 0);
  for (let i = 370; i >= 0; i--) {
    const date = new Date(end); date.setUTCDate(date.getUTCDate() - i);
    const active = rand() > 0.62;
    const count = active ? 1 + Math.floor(rand() * 6) : 0;
    days.push({ date: date.toISOString().slice(0, 10), count, level: count === 0 ? 0 : Math.min(4, Math.ceil(count / 3)) });
  }
  // Plant a visible longest streak so the animation reads in preview.
  for (let i = 300; i < 321; i++) { days[i].count = 3 + (i % 5); days[i].level = 3; }
  return {
    sample: true,
    stats: { commits: 412, pullRequests: 38, issues: 24, stars: 17, repos: 21, followers: 11 },
    languages: [
      { name: 'Python', color: '#3572A5', percent: 31 }, { name: 'Java', color: '#b07219', percent: 24 },
      { name: 'TypeScript', color: '#3178c6', percent: 16 }, { name: 'C++', color: '#f34b7d', percent: 12 },
      { name: 'JavaScript', color: '#f1e05a', percent: 10 }, { name: 'Other', color: '#8b8b8b', percent: 7 },
    ],
    calendar: { total: days.reduce((a, d) => a + d.count, 0), days },
    streaks: {
      current: { length: 6, start: days[365].date, end: days[370].date },
      longest: { length: 21, start: days[300].date, end: days[320].date },
    },
  };
}
let data = sampleData();
try {
  await access(join(root, 'profile/data/github.json'));
  data = JSON.parse(await readFile(join(root, 'profile/data/github.json'), 'utf8'));
} catch { /* sample data stays, and gets labelled */ }

// ---------- themes ----------
const THEMES = {
  // Palette "Golden Luxe": #EDE7C7 cream · #8B0000 dark red
  // #5B0202 deep red · #200E01 near-black brown, with a derived gold #C9A227
  // as the bridge shade between red and cream.
  light: {
    bg: '#EDE7C7', border: '#D8CFA3', text: '#200E01', sub: '#7A5A3A', accent: '#8B0000',
    squares: ['#E3D9B4', '#D9C98F', '#C9A227', '#8B0000', '#5B0202'],
    avatar: ['#EDE7C7', '#E0D3A0', '#C9A227', '#B3541E', '#8B0000', '#5B0202', '#200E01'],
    tile: '#F4EFD8',
  },
  dark: {
    bg: '#200E01', border: '#4A1A08', text: '#EDE7C7', sub: '#C9B98F', accent: '#C9A227',
    squares: ['#2E1408', '#5B0202', '#8B0000', '#C9A227', '#EDE7C7'],
    avatar: ['#200E01', '#3A0E04', '#5B0202', '#8B0000', '#B3541E', '#C9A227', '#EDE7C7'],
    tile: '#2A1408',
  },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const delay = (s) => ` style="--d:${s.toFixed(2)}s"`;
const sq = (x, y, size, fill, cls = 'pop', d = 0, r = 2) =>
  `<rect class="${cls}"${delay(d)} x="${x}" y="${y}" width="${size}" height="${size}" rx="${r}" fill="${fill}"/>`;
const text = (x, y, content, size, fill, { weight = 400, anchor = 'start', cls = 'fade', d = 0 } = {}) =>
  `<text class="${cls}"${delay(d)} x="${x}" y="${y}" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${esc(content)}</text>`;
const sampleLabel = (t, w) => data.sample ? text(w - 28, 40, 'Sample data', 15, t.sub, { anchor: 'end', d: 0.2 }) : '';
const title = (t, label, d = 0) => text(48, 58, label, 26, t.text, { weight: 700, d });

function wrap(str, max) {
  const words = str.split(' '); const lines = []; let line = '';
  for (const word of words) {
    if ((line + ' ' + word).trim().length > max && line) { lines.push(line); line = word; }
    else line = (line + ' ' + word).trim();
  }
  if (line) lines.push(line);
  return lines.slice(0, 3);
}

// ---------- avatar pixels ----------
let avatarInput = join(root, 'profile/avatar.jpg');
try { await access(avatarInput); } catch {
  // No local photo committed: use the current GitHub avatar instead.
  const res = await fetch(`https://github.com/${config.username}.png?size=800`);
  if (!res.ok) throw new Error(`Could not fetch GitHub avatar: ${res.status}`);
  avatarInput = Buffer.from(await res.arrayBuffer());
}
const { data: pixels } = await sharp(avatarInput)
  .resize(40, 40, { fit: 'cover' }).grayscale().normalise().raw()
  .toBuffer({ resolveWithObject: true });

// ---------- pixel font (5x7) ----------
const GLYPHS = {
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

// ---------- icons ----------
const ICON_MAP = {
  Python: 'siPython', Java: null, 'C++': 'siCplusplus', C: 'siC', JavaScript: 'siJavascript',
  TypeScript: 'siTypescript', Swift: 'siSwift', React: 'siReact', HTML5: 'siHtml5', CSS3: 'siCss',
  FastAPI: 'siFastapi', PostgreSQL: 'siPostgresql', MySQL: 'siMysql', Supabase: 'siSupabase',
  Flutter: 'siFlutter', Git: 'siGit', github: 'siGithub', x: 'siX', linkedin: null, mail: null,
};
function iconSvg(name, t, x, y, size, cls = '', d = 0) {
  const key = ICON_MAP[name];
  const icon = key ? icons[key] : null;
  if (icon) {
    let fill = `#${icon.hex}`;
    const lum = parseInt(icon.hex.slice(0, 2), 16) * 0.3 + parseInt(icon.hex.slice(2, 4), 16) * 0.59 + parseInt(icon.hex.slice(4, 6), 16) * 0.11;
    if (t === THEMES.dark && lum < 60) fill = t.text;
    if (t === THEMES.light && lum > 225) fill = t.text;
    const scale = size / 24;
    return `<g class="${cls}"${delay(d)} transform="translate(${x} ${y}) scale(${scale})"><path d="${icon.path}" fill="${fill}"/></g>`;
  }
  // Hand-drawn line icons where simple-icons has no logo (Java, LinkedIn, mail).
  const stroke = t.accent; const s = size / 24;
  const paths = {
    Java: '<path d="M5 10h11v6a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M16 11h2a2.5 2.5 0 0 1 0 5h-2"/><path d="M8 3c0 2-1.5 2-1.5 4M12 3c0 2-1.5 2-1.5 4"/>',
    linkedin: '<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M8 11v5M8 8v.01M12 16v-5m0 2.5c0-1.4 1-2.5 2.3-2.5S17 12.1 17 13.5V16"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
  };
  return `<g class="${cls}"${delay(d)} transform="translate(${x} ${y}) scale(${s})" fill="none" stroke="${stroke}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${paths[name] || paths.mail}</g>`;
}

// ---------- cards ----------
function headerCard(t, themeName) {
  const parts = [];
  // Avatar: 40x40 squares, shades flipped between themes so the face always reads.
  for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) {
    const lum = pixels[y * 40 + x];
    const idx = themeName === 'light'
      ? Math.round(((255 - lum) / 255) * 6)
      : Math.round((lum / 255) * 6);
    parts.push(sq(52 + x * 8, 50 + y * 8, 7, t.avatar[idx], 'pop', (x + y) * 0.011, 1.5));
  }
  // Name on a random contribution grid; the name's squares light up left to right.
  const rand = seededRandom(42);
  const name = config.shortName.toUpperCase();
  const cols = name.length * 6 - 1;
  const cell = Math.min(27, Math.floor(730 / cols));
  const step = cell + 4; const ox = 432; const oy = 58;
  for (let r = 0; r < 7; r++) for (let c = 0; c < cols; c++) {
    const letter = name[Math.floor(c / 6)];
    const inLetter = c % 6 < 5 && (GLYPHS[letter] || GLYPHS[' '])[r][c % 6] === '1';
    if (inLetter) {
      parts.push(sq(ox + c * step, oy + r * step, cell, t.squares[4], 'pop', 0.35 + c * 0.045, 4));
    } else {
      const level = rand() > 0.55 ? 1 : 0;
      parts.push(sq(ox + c * step, oy + r * step, cell, t.squares[level], 'pop', rand() * 0.3, 4));
    }
  }
  const nameW = cols * step;
  parts.push(`<defs><linearGradient id="sweep" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="nameClip"><rect x="${ox}" y="${oy}" width="${nameW}" height="${7 * step}"/></clipPath></defs>`);
  parts.push(`<g clip-path="url(#nameClip)"><rect class="sweep" x="${ox - 180}" y="${oy}" width="180" height="${7 * step}" fill="url(#sweep)"/></g>`);
  parts.push(text(ox, 318, config.fullName, 31, t.text, { weight: 700, d: 1.0 }));
  parts.push(text(ox, 354, config.role, 21, t.sub, { d: 1.15 }));
  parts.push(text(ox, 386, `⌖ ${config.location}   ·   @${config.username}`, 20, t.accent, { d: 1.3 }));
  return { w: 1280, h: 420, body: parts.join('') };
}

function hashOf(str) {
  let h = 0x811c9dc5;
  for (const ch of str) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(7, '0').slice(0, 7);
}
function aboutCard(t) {
  const parts = [title(t, '$ git log --graph --oneline')];
  const rows = config.about;
  const top = 112; const gap = 62;
  const lineH = gap * (rows.length - 1);
  parts.push(`<line class="draw" x1="92" y1="${top - 8}" x2="92" y2="${top + lineH}" stroke="${t.squares[2]}" stroke-width="3" stroke-dasharray="${lineH + 8}" stroke-dashoffset="0"/>`);
  rows.forEach((row, i) => {
    const y = top + i * gap; const d = 0.3 + i * 0.45;
    parts.push(sq(84, y - 16, 16, i === 0 ? t.squares[4] : t.squares[3], 'pop', d, 4));
    parts.push(text(132, y, hashOf(row.message), 21, t.accent, { d }));
    const head = i === 0 ? '(HEAD -> main) ' : '';
    parts.push(text(238, y, head + row.message, 21, t.text, { d: d + 0.08 }));
    parts.push(text(1232, y, row.when, 19, t.sub, { anchor: 'end', d: d + 0.15 }));
  });
  return { w: 1280, h: top + lineH + 56, body: parts.join('') };
}

function stackCard(t) {
  const parts = [title(t, '$ ls ~/stack')];
  const tileW = 134; const tileH = 116; const gap = 16; const ox = 48; const oy = 84;
  config.stack.slice(0, 16).forEach((name, i) => {
    const x = ox + (i % 8) * (tileW + gap); const y = oy + Math.floor(i / 8) * (tileH + gap);
    const d = 0.15 + i * 0.09;
    parts.push(`<g class="flip"${delay(d)}><rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="14" fill="${t.tile}" stroke="${t.border}"/>${iconSvg(name, t, x + tileW / 2 - 23, y + 18, 46)}${text(x + tileW / 2, y + 94, name, 17, t.text, { anchor: 'middle', cls: '' })}</g>`);
  });
  return { w: 1280, h: oy + 2 * tileH + gap + 40, body: parts.join('') };
}

function statsCard(t) {
  const items = [
    ['Commits', data.stats.commits], ['PRs', data.stats.pullRequests], ['Issues', data.stats.issues],
    ['Stars', data.stats.stars], ['Repos', data.stats.repos],
  ];
  const parts = [title(t, '$ git stats'), sampleLabel(t, 630)];
  const max = Math.max(...items.map(([, v]) => v), 1);
  const baseline = 314;
  items.forEach(([label, value], i) => {
    const cx = 78 + i * 118;
    const blocks = Math.max(1, Math.round(Math.pow(Math.log10(value + 1) / Math.log10(max + 1), 1.6) * 9));
    for (let b = 0; b < blocks; b++) {
      const y = baseline - (b + 1) * 22;
      parts.push(`<rect class="drop"${delay(0.2 + i * 0.12 + b * 0.07)} x="${cx - 27}" y="${y}" width="54" height="18" rx="4" fill="${t.squares[Math.min(4, 1 + Math.floor(b / 3))]}"/>`);
    }
    parts.push(text(cx, baseline - blocks * 22 - 14, String(value), 26, t.text, { weight: 700, anchor: 'middle', d: 0.4 + i * 0.12 }));
    parts.push(text(cx, baseline + 34, label, 17, t.sub, { anchor: 'middle', d: 0.5 + i * 0.12 }));
  });
  parts.push(`<line x1="40" y1="${baseline + 2}" x2="590" y2="${baseline + 2}" stroke="${t.border}" stroke-width="2"/>`);
  return { w: 630, h: 392, body: parts.join('') };
}

function languagesCard(t) {
  const parts = [title(t, '$ languages'), sampleLabel(t, 630)];
  const cells = [];
  let acc = 0;
  for (const lang of data.languages) {
    const n = Math.round(lang.percent);
    for (let i = 0; i < n && cells.length < 100; i++) cells.push(lang);
    acc += n;
  }
  while (cells.length < 100) cells.push(null);
  cells.forEach((lang, i) => {
    const x = 48 + (i % 10) * 30; const y = 88 + Math.floor(i / 10) * 27;
    parts.push(sq(x, y, 25, lang ? (lang.color || t.accent) : t.squares[0], 'pop', 0.15 + i * 0.016, 5));
  });
  data.languages.slice(0, 6).forEach((lang, i) => {
    const y = 112 + i * 42;
    parts.push(sq(392, y - 17, 18, lang.color || t.accent, 'pop', 0.5 + i * 0.1, 4));
    parts.push(text(424, y, lang.name, 19, t.text, { d: 0.55 + i * 0.1 }));
    parts.push(text(590, y, `${lang.percent.toFixed(lang.percent % 1 ? 1 : 0)}%`, 19, t.sub, { anchor: 'end', d: 0.6 + i * 0.1 }));
  });
  parts.push(text(48, 372, 'each square = 1% of my code', 15, t.sub, { d: 1.8 }));
  return { w: 630, h: 392, body: parts.join('') };
}

const fmtDate = (iso) => iso ? new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
function streakCard(t) {
  const parts = [title(t, '$ contributions --last-year'), sampleLabel(t, 1280)];
  const days = data.calendar.days.slice(-371);
  const { longest, current } = data.streaks;
  const cell = 12; const step = 14.5; const ox = 48; const oy = 150;
  days.forEach((day, i) => {
    const week = Math.floor(i / 7); const dow = i % 7;
    const inStreak = longest.start && day.date >= longest.start && day.date <= longest.end && day.count > 0;
    parts.push(sq(ox + week * step, oy + dow * step, cell, t.squares[day.level] || t.squares[0], 'pop', 0.1 + week * 0.018, 2.5));
    if (inStreak) {
      const idx = Math.round((Date.parse(day.date) - Date.parse(longest.start)) / 86400000);
      parts.push(sq(ox + week * step - 1.5, oy + dow * step - 1.5, cell + 3, t.squares[4], 'pop', 1.4 + idx * 0.09, 3));
    }
  });
  parts.push(text(ox, oy + 7 * step + 38, 'longest streak lights up day by day', 16, t.sub, { d: 1.2 }));
  const px = 880;
  const rows = [
    ['total contributions', String(data.calendar.total), 'last 12 months'],
    ['current streak', `${current.length} days`, current.start ? `${fmtDate(current.start)} → ${fmtDate(current.end)}` : ''],
    ['longest streak', `${longest.length} days`, longest.start ? `${fmtDate(longest.start)} → ${fmtDate(longest.end)}` : ''],
  ];
  rows.forEach(([label, value, note], i) => {
    const y = 128 + i * 92; const d = 0.4 + i * 0.25;
    parts.push(sq(px, y - 26, 14, t.squares[4 - i], 'pop', d, 3));
    parts.push(text(px + 30, y - 12, label, 17, t.sub, { d }));
    parts.push(text(px + 30, y + 26, value, 34, t.text, { weight: 700, d: d + 0.08 }));
    if (note) parts.push(text(px + 30, y + 52, note, 15, t.sub, { d: d + 0.16 }));
  });
  return { w: 1280, h: 420, body: parts.join('') };
}

function projectsHeading(t) {
  const parts = [title(t, '$ ls ~/projects')];
  for (let i = 0; i < 12; i++) parts.push(sq(1050 + i * 16, 38, 11, t.squares[i % 5], 'pop', 0.2 + i * 0.06, 2));
  return { w: 1280, h: 96, body: parts.join('') };
}

const LANG_COLORS = { TypeScript: '#3178c6', JavaScript: '#f1e05a', 'C++': '#f34b7d', Python: '#3572A5', Java: '#b07219', 'Jupyter Notebook': '#DA5B0B', Swift: '#F05138', C: '#555555' };
function projectCard(t, project, index) {
  const parts = [];
  parts.push(sq(40, 42, 16, t.squares[4], 'pop', 0.15, 4));
  parts.push(text(70, 58, project.name, 29, t.text, { weight: 700, d: 0.2 }));
  parts.push(text(590, 58, '↗', 26, t.accent, { anchor: 'end', d: 0.3 }));
  wrap(project.description, 47).forEach((line, i) => parts.push(text(40, 100 + i * 28, line, 19, t.sub, { d: 0.35 + i * 0.1 })));
  const y = 178;
  parts.push(`<circle class="pop"${delay(0.6)} cx="49" cy="${y - 6}" r="8" fill="${LANG_COLORS[project.language] || t.accent}"/>`);
  parts.push(text(68, y, project.language, 17, t.text, { d: 0.65 }));
  let tx = 68 + project.language.length * 11 + 26;
  for (const tag of project.tags) {
    const w = tag.length * 10 + 24;
    parts.push(`<g class="fade"${delay(0.75)}><rect x="${tx}" y="${y - 22}" width="${w}" height="30" rx="15" fill="none" stroke="${t.border}"/>${text(tx + w / 2, y - 1, tag, 15, t.sub, { anchor: 'middle', cls: '' })}</g>`);
    tx += w + 10;
  }
  return { w: 630, h: 216, body: parts.join('') };
}

function linkCard(t, link, index) {
  const parts = [
    iconSvg(link.icon, t, 34, 30, 44, 'flip', 0.15 + index * 0.1),
    text(96, 66, link.label, 23, t.text, { weight: 700, d: 0.25 + index * 0.1 }),
  ];
  for (let i = 0; i < 4; i++) parts.push(sq(244 + i * 13, 74, 9, t.squares[(i + index) % 5], 'pop', 0.4 + i * 0.07, 2));
  return { w: 312, h: 104, body: parts.join('') };
}

function footerCard(t) {
  const parts = [text(48, 62, '$ git push origin main', 26, t.text, { weight: 700, d: 0.1 })];
  for (let i = 0; i < 44; i++) {
    parts.push(sq(48 + i * 27, 92, 21, t.squares[Math.min(4, 1 + Math.floor(i / 12))], 'pop', 0.5 + i * 0.045, 4));
  }
  parts.push(text(48, 162, 'Everything up-to-date.', 21, t.accent, { weight: 700, d: 2.6 }));
  parts.push(text(1232, 162, 'code · break · fix · repeat', 18, t.sub, { anchor: 'end', d: 2.8 }));
  return { w: 1280, h: 196, body: parts.join('') };
}

// ---------- SVG assembly with subsetted JetBrains Mono ----------
const fontCache = new Map();
async function fontCss(chars) {
  const key = [...new Set(chars)].sort().join('');
  if (fontCache.has(key)) return fontCache.get(key);
  let css = '';
  for (const weight of [400, 700]) {
    const file = join(root, `node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-${weight}-normal.woff`);
    const subset = await subsetFont(await readFile(file), key || ' ', { targetFormat: 'woff2' });
    css += `@font-face{font-family:'JetBrains Mono';font-weight:${weight};src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2');}`;
  }
  fontCache.set(key, css);
  return css;
}

async function toSvg(card, t) {
  const visibleText = card.body.replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"');
  const css = `
    ${await fontCss(visibleText)}
    text{font-family:'JetBrains Mono',ui-monospace,monospace}
    .pop,.fade,.flip,.drop{transform-box:fill-box;transform-origin:center;animation-duration:12s;animation-iteration-count:infinite;animation-timing-function:ease-in-out;animation-fill-mode:backwards;animation-delay:var(--d,0s)}
    .pop{animation-name:pop}.fade{animation-name:fade}.flip{animation-name:flip}.drop{animation-name:drop}
    @keyframes pop{0%{opacity:0;transform:scale(.2)}3%{opacity:1;transform:scale(1.18)}5%,84%{opacity:1;transform:scale(1)}90%,100%{opacity:0;transform:scale(.6)}}
    @keyframes fade{0%{opacity:0;transform:translateY(10px)}4%,84%{opacity:1;transform:translateY(0)}90%,100%{opacity:0}}
    @keyframes flip{0%{opacity:0;transform:perspective(500px) rotateY(88deg)}5%,84%{opacity:1;transform:perspective(500px) rotateY(0)}90%,100%{opacity:0;transform:perspective(500px) rotateY(-60deg)}}
    @keyframes drop{0%{opacity:0;transform:translateY(-26px)}4%{opacity:1;transform:translateY(3px)}6%,84%{opacity:1;transform:translateY(0)}90%,100%{opacity:0}}
    .draw{animation:draw 12s ease-in-out infinite;animation-fill-mode:backwards}
    @keyframes draw{0%{stroke-dashoffset:400}12%,84%{stroke-dashoffset:0}90%,100%{opacity:0}}
    .sweep{animation:sweep 12s ease-in-out infinite}
    @keyframes sweep{0%,18%{transform:translateX(0);opacity:0}24%{opacity:1}42%,100%{transform:translateX(980px);opacity:0}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${card.w}" height="${card.h}" viewBox="0 0 ${card.w} ${card.h}" role="img"><style>${css}</style><rect x="1" y="1" width="${card.w - 2}" height="${card.h - 2}" rx="18" fill="${t.bg}" stroke="${t.border}" stroke-width="2"/>${card.body}</svg>\n`;
}

// ---------- render everything ----------
const builders = [
  ['header', (t, name) => headerCard(t, name)],
  ['about', (t) => aboutCard(t)],
  ['stack', (t) => stackCard(t)],
  ['stats', (t) => statsCard(t)],
  ['languages', (t) => languagesCard(t)],
  ['streak', (t) => streakCard(t)],
  ['projects-heading', (t) => projectsHeading(t)],
  ...config.projects.map((p, i) => [`project-${i + 1}`, (t) => projectCard(t, p, i)]),
  ...config.links.map((l, i) => [`link-${i + 1}`, (t) => linkCard(t, l, i)]),
  ['footer', (t) => footerCard(t)],
];

await mkdir(join(root, 'profile/cards'), { recursive: true });
for (const [name, build] of builders) {
  for (const themeName of ['light', 'dark']) {
    const svg = await toSvg(build(THEMES[themeName], themeName), THEMES[themeName]);
    await writeFile(join(root, `profile/cards/${name}-${themeName}.svg`), svg);
  }
}
console.log(`Rendered ${builders.length * 2} cards (${data.sample ? 'sample data, labelled' : 'real GitHub data'}).`);

// ---------- README ----------
const pic = (name, alt, width) =>
  `<picture><source media="(prefers-color-scheme: dark)" srcset="profile/cards/${name}-dark.svg"><source media="(prefers-color-scheme: light)" srcset="profile/cards/${name}-light.svg"><img alt="${esc(alt)}" src="profile/cards/${name}-dark.svg" width="${width}"></picture>`;
const linkedPic = (name, alt, width, url) => `<a href="${url}">${pic(name, alt, width)}</a>`;

const readme = `<div align="center">

${pic('header', `${config.fullName} — ${config.role}, ${config.location}`, '100%')}

${pic('about', 'About me, as a git log', '100%')}

${pic('stack', 'My stack', '100%')}

${pic('stats', 'GitHub stats', '49%')} ${pic('languages', 'Languages by share of code', '49%')}

${pic('streak', 'Contribution streak', '100%')}

${pic('projects-heading', 'Projects', '100%')}

${config.projects.map((p, i) => linkedPic(`project-${i + 1}`, `${p.name} — ${p.description}`, '49%', p.url)).join(' ')}

${config.links.map((l, i) => linkedPic(`link-${i + 1}`, l.label, '23%', l.url)).join(' ')}

${pic('footer', 'git push origin main — everything up-to-date', '100%')}

</div>
`;
await writeFile(join(root, 'README.md'), readme);

// ---------- local preview (gitignored) ----------
const previewSection = (themeName) => `
<section class="${themeName}"><h2>${themeName}</h2><div class="readme">
${builders.map(([name]) => {
  const half = name.startsWith('project-') || name === 'stats' || name === 'languages';
  const quarter = name.startsWith('link-');
  const cls = quarter ? 'quarter' : half ? 'half' : 'full';
  return `<img class="${cls}" src="profile/cards/${name}-${themeName}.svg" alt="${name}">`;
}).join('\n')}
</div></section>`;
await writeFile(join(root, 'preview.html'), `<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>body{margin:0;font-family:monospace}section{padding:32px 16px}.light{background:#fff;color:#111}.dark{background:#0d1117;color:#eee}
.readme{max-width:900px;margin:auto;display:flex;flex-wrap:wrap;gap:10px}.full{width:100%}.half{width:calc(50% - 5px)}.quarter{width:calc(25% - 8px)}img{display:block}</style>
${previewSection('dark')}${previewSection('light')}\n`);
console.log('Wrote README.md and preview.html');
