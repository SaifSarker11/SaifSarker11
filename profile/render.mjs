// Renders the one hero image (dark + light) and README.md.
// Design rules live in ../DESIGN.md. Keep it that way: one signature,
// plain text below, nothing GitHub already shows.
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import subsetFont from 'subset-font';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const config = JSON.parse(await readFile(join(root, 'profile/config.json'), 'utf8'));

const THEMES = {
  dark: {
    ground: '#200E01', ink: '#EDE7C7', muted: '#C9B98F', accent: '#C9A227',
    squares: ['#2E1408', '#5B0202', '#8B0000', '#C9A227', '#EDE7C7'],
    portrait: ['#200E01', '#3A0E04', '#5B0202', '#8B0000', '#B3541E', '#C9A227', '#EDE7C7'],
  },
  light: {
    ground: '#EDE7C7', ink: '#200E01', muted: '#6E4A26', accent: '#8B0000',
    squares: ['#E3D9B4', '#D9C98F', '#C9A227', '#8B0000', '#5B0202'],
    portrait: ['#EDE7C7', '#E0D3A0', '#C9A227', '#B3541E', '#8B0000', '#5B0202', '#200E01'],
  },
};

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// Portrait pixels: local photo if present, else the GitHub avatar.
let avatarInput = join(root, 'profile/avatar.jpg');
try { await access(avatarInput); } catch {
  const res = await fetch(`https://github.com/${config.username}.png?size=800`);
  if (!res.ok) throw new Error(`Could not fetch GitHub avatar: ${res.status}`);
  avatarInput = Buffer.from(await res.arrayBuffer());
}
const GRID = 36;
const { data: pixels } = await sharp(avatarInput)
  .resize(GRID, GRID, { fit: 'cover' }).grayscale().normalise().raw()
  .toBuffer({ resolveWithObject: true });

async function fontFace(family, pkg, file, weight, chars) {
  const subset = await subsetFont(await readFile(join(root, `node_modules/${pkg}/files/${file}`)), chars, { targetFormat: 'woff2' });
  return `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/woff2;base64,${subset.toString('base64')}) format('woff2');}`;
}

async function hero(themeName) {
  const t = THEMES[themeName];
  const W = 1280; const H = 520; const margin = 72;
  const parts = [`<rect width="${W}" height="${H}" fill="${t.ground}"/>`];

  // Portrait: the one signature. Squares build once, then hold.
  const cell = 10; const gap = 1.6; const step = cell + gap;
  const size = GRID * step - gap;
  const px = W - margin - size; const py = (H - size) / 2;
  for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) {
    const lum = pixels[y * GRID + x];
    const idx = themeName === 'light'
      ? Math.round(((255 - lum) / 255) * 6)
      : Math.round((lum / 255) * 6);
    const d = ((x + y) * 0.014).toFixed(2);
    parts.push(`<rect class="sq" style="--d:${d}s" x="${(px + x * step).toFixed(1)}" y="${(py + y * step).toFixed(1)}" width="${cell}" height="${cell}" fill="${t.portrait[idx]}"/>`);
  }
  // One gold rule under the portrait. Nothing else decorative.
  parts.push(`<defs><linearGradient id="sweep" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.28"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient><clipPath id="portraitClip"><rect x="${px}" y="${py}" width="${size}" height="${size}"/></clipPath></defs>`);
  parts.push(`<g clip-path="url(#portraitClip)"><rect class="sweep" x="${px - 160}" y="${py}" width="160" height="${size}" fill="url(#sweep)"/></g>`);
  parts.push(`<rect class="rule" x="${px}" y="${py + size + 18}" width="${size}" height="3" fill="${t.accent}"/>`);

  // Name, one sentence, location. Left aligned, equal edges.
  const [first, ...rest] = config.name.split(' ');
  parts.push(`<text class="rise" style="--d:.15s" x="${margin}" y="196" font-family="Fraunces,Georgia,serif" font-size="96" font-weight="600" fill="${t.ink}">${esc(first)} ${esc(rest[0] || '')}</text>`);
  parts.push(`<text class="rise" style="--d:.3s" x="${margin}" y="300" font-family="Fraunces,Georgia,serif" font-size="96" font-weight="600" fill="${t.ink}">${esc(rest.slice(1).join(' '))}</text>`);
  parts.push(`<text class="rise" style="--d:.5s" x="${margin}" y="372" font-family="'Public Sans',Helvetica,Arial,sans-serif" font-size="27" fill="${t.muted}">`);
  const words = config.sentence.split(' ');
  let mid = 1; let best = 1e9;
  for (let i = 1; i < words.length; i++) {
    const diff = Math.abs(words.slice(0, i).join(' ').length - words.slice(i).join(' ').length);
    if (diff < best) { best = diff; mid = i; }
  }
  parts.push(`<tspan x="${margin}" dy="0">${esc(words.slice(0, mid).join(' '))}</tspan>`);
  parts.push(`<tspan x="${margin}" dy="38">${esc(words.slice(mid).join(' '))}</tspan></text>`);
  parts.push(`<text class="rise" style="--d:.65s" x="${margin}" y="472" font-family="'Public Sans',Helvetica,Arial,sans-serif" font-size="21" fill="${t.accent}">${esc(config.location)}</text>`);

  const chars = `${config.name} ${config.sentence} ${config.location}`;
  const css = `
    ${await fontFace('Fraunces', '@fontsource/fraunces', 'fraunces-latin-600-normal.woff', 600, chars)}
    ${await fontFace('Public Sans', '@fontsource/public-sans', 'public-sans-latin-400-normal.woff', 400, chars)}
    .sq{transform-box:fill-box;transform-origin:center;animation:build .55s cubic-bezier(.2,.9,.3,1.4) both,shimmer 7s ease-in-out infinite;animation-delay:var(--d,0s),calc(var(--d,0s) + 2.2s)}
    @keyframes build{from{opacity:0;transform:scale(.2) rotate(45deg)}to{opacity:1;transform:scale(1) rotate(0)}}
    @keyframes shimmer{0%,18%,100%{opacity:1}8%{opacity:.45}}
    .rise{animation:rise .8s cubic-bezier(.2,.8,.2,1) both;animation-delay:var(--d,0s)}
    @keyframes rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:translateY(0)}}
    .sweep{animation:sweep 7s ease-in-out infinite}
    @keyframes sweep{0%,22%{transform:translateX(0);opacity:0}30%{opacity:1}52%,100%{transform:translateX(${420 + 320}px);opacity:0}}
    .rule{transform-box:fill-box;transform-origin:left center;animation:rule 1s cubic-bezier(.2,.8,.2,1) .9s both}
    @keyframes rule{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><title>${esc(config.name)}. ${esc(config.sentence)}</title><style>${css}</style>${parts.join('')}</svg>\n`;
}


const NOW = [
  ['Small models, little data', 'Distillation, fine-tuning and synthetic data for narrow tasks, tested on phishing and DDoS detection.'],
  ['Explainable network defence', 'Deep learning for malicious traffic classification that can say why it flagged a flow. CCRI, Asia University.'],
  ['Precision livestock ML', 'Poultry disease prediction from sensor data, and feed formulation as an optimisation problem.'],
];

async function panel(themeName, kind) {
  const t = THEMES[themeName];
  const W = 1280; const margin = 72;
  const parts = [];
  let H;
  if (kind === 'now') {
    H = 470;
    parts.push(`<rect width="${W}" height="${H}" fill="${t.ground}"/>`);
    parts.push(`<text class="rise" style="--d:.05s" x="${margin}" y="92" font-family="Fraunces,Georgia,serif" font-size="52" font-weight="600" fill="${t.ink}">What I am working on</text>`);
    NOW.forEach(([head, body], i) => {
      const y = 168 + i * 104; const d = 0.25 + i * 0.22;
      parts.push(`<rect class="sq" style="--d:${d}s" x="${margin}" y="${y - 24}" width="18" height="18" fill="${t.squares[4 - i]}"/>`);
      parts.push(`<text class="rise" style="--d:${d + 0.08}s" x="${margin + 44}" y="${y}" font-family="'Public Sans',Helvetica,Arial,sans-serif" font-size="30" font-weight="700" fill="${t.ink}">${esc(head)}</text>`);
      parts.push(`<text class="rise" style="--d:${d + 0.16}s" x="${margin + 44}" y="${y + 38}" font-family="'Public Sans',Helvetica,Arial,sans-serif" font-size="22" fill="${t.muted}">${esc(body)}</text>`);
      if (i < NOW.length - 1) parts.push(`<line class="rule" x1="${margin}" y1="${y + 62}" x2="${W - margin}" y2="${y + 62}" stroke="${t.squares[1]}" stroke-width="1.5"/>`);
    });
  } else {
    H = 300;
    parts.push(`<rect width="${W}" height="${H}" fill="${t.ground}"/>`);
    parts.push(`<text class="rise" style="--d:.05s" x="${margin}" y="92" font-family="Fraunces,Georgia,serif" font-size="52" font-weight="600" fill="${t.ink}">Tools</text>`);
    const lines = [
      'Python, Java, C++, TypeScript and Swift day to day.',
      'React and FastAPI when something needs a face.',
      'PostgreSQL and Supabase when it needs a memory, Flutter when it needs a pocket.',
    ];
    lines.forEach((line, i) => {
      parts.push(`<rect class="sq" style="--d:${0.25 + i * 0.18}s" x="${margin}" y="${140 + i * 52}" width="14" height="14" fill="${t.squares[3 - i]}"/>`);
      parts.push(`<text class="rise" style="--d:${0.33 + i * 0.18}s" x="${margin + 38}" y="${154 + i * 52}" font-family="'Public Sans',Helvetica,Arial,sans-serif" font-size="25" fill="${t.muted}">${esc(line)}</text>`);
    });
  }
  const chars = `${config.name} ${config.sentence} ${config.location} What I am working on Tools ${NOW.flat().join(' ')} Python, Java, C++, TypeScript and Swift day to day. React and FastAPI when something needs a face. PostgreSQL and Supabase when it needs a memory, Flutter when it needs a pocket.`;
  const css = `
    ${await fontFace('Fraunces', '@fontsource/fraunces', 'fraunces-latin-600-normal.woff', 600, chars)}
    ${await fontFace('Public Sans', '@fontsource/public-sans', 'public-sans-latin-400-normal.woff', 400, chars)}
    ${await fontFace('Public Sans', '@fontsource/public-sans', 'public-sans-latin-700-normal.woff', 700, chars)}
    .sq{transform-box:fill-box;transform-origin:center;animation:build .55s cubic-bezier(.2,.9,.3,1.4) both;animation-delay:var(--d,0s)}
    @keyframes build{from{opacity:0;transform:scale(.2) rotate(45deg)}to{opacity:1;transform:scale(1) rotate(0)}}
    .rise{animation:rise .8s cubic-bezier(.2,.8,.2,1) both;animation-delay:var(--d,0s)}
    @keyframes rise{from{opacity:0;transform:translateY(22px)}to{opacity:1;transform:translateY(0)}}
    .rule{transform-box:fill-box;transform-origin:left center;animation:rule 1.1s cubic-bezier(.2,.8,.2,1) .4s both}
    @keyframes rule{from{transform:scaleX(0)}to{transform:scaleX(1)}}
    @media (prefers-reduced-motion:reduce){*{animation:none!important}}`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img"><style>${css}</style>${parts.join('')}</svg>\n`;
}

await mkdir(join(root, 'profile'), { recursive: true });
for (const themeName of ['dark', 'light']) {
  await writeFile(join(root, `profile/header-${themeName}.svg`), await hero(themeName));
  await writeFile(join(root, `profile/now-${themeName}.svg`), await panel(themeName, 'now'));
  await writeFile(join(root, `profile/tools-${themeName}.svg`), await panel(themeName, 'tools'));
}

const readme = `<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/header-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="profile/header-light.svg">
  <img alt="Md. Saif-Al Sarker. I study how far small language models can go on very little data. Portrait redrawn in contribution squares." src="profile/header-dark.svg" width="100%">
</picture>

I'm a software engineering student in Dhaka, and a research intern with
CCRI at Asia University, Taiwan. My work sits where machine learning
meets security and agriculture: small models under data scarcity,
explainable detection of malicious network traffic, and sensor-based
poultry health prediction.

Outside research I build things end to end, a real-time
social-deduction game set in 1757 Bengal and a filesystem database
written from scratch in C++ among them. The pinned repositories below
are the honest version of that list, and the contribution graph under
them is the honest version of my consistency.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/now-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="profile/now-light.svg">
  <img alt="What I am working on: small models on little data, explainable network defence, precision livestock ML." src="profile/now-dark.svg" width="100%">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="profile/tools-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="profile/tools-light.svg">
  <img alt="Tools: Python, Java, C++, TypeScript, Swift, React, FastAPI, PostgreSQL, Supabase, Flutter." src="profile/tools-dark.svg" width="100%">
</picture>

**Elsewhere**

[LinkedIn](https://www.linkedin.com/in/md-saif-al-sarker-7a0a48320/),
[X](https://www.x.com/SaifSarker11),
[Email](mailto:msasarker2016@gmail.com)

Code, break, fix, repeat.
`;
await writeFile(join(root, 'README.md'), readme);
await writeFile(join(root, 'preview.html'), `<!doctype html><meta charset="utf-8"><title>Profile preview</title>
<style>body{margin:0;font-family:Georgia,serif}section{padding:32px 16px}.dark{background:#0d1117;color:#e6edf3}.light{background:#fff;color:#1f2328}
.wrap{max-width:900px;margin:auto}img{width:100%;display:block}p,li{font-family:-apple-system,Helvetica,Arial,sans-serif;line-height:1.6}</style>
<section class="dark"><div class="wrap"><img src="profile/header-dark.svg" alt=""></div></section>
<section class="light"><div class="wrap"><img src="profile/header-light.svg" alt=""></div></section>\n`);
console.log('Rendered header, now, tools (dark + light), README.md, preview.html');
