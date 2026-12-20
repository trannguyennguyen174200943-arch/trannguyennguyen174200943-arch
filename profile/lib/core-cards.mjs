import sharp from 'sharp';
import { createHash } from 'node:crypto';
import { readFile, access, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { nameGrid } from './pixel-font.mjs';

async function placeholder(root) {
  const target = resolve(root, 'profile/assets/avatar-placeholder.png');
  try { await access(target); } catch {
    // A deliberately generic geometric avatar, never presented as a real photo.
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400">
      <rect width="400" height="400" fill="#fff"/>
      <path d="M64 400V320h32v-32h48v-32h112v32h48v32h32v80z" fill="#666"/>
      <path d="M160 232h80v72h-80z" fill="#aaa"/>
      <path d="M112 96h32V64h112v32h32v112h-32v48H144v-48h-32z" fill="#bdbdbd"/>
      <path d="M112 96h32V64h112v32h32v48h-48v-32h-96v48h-32z" fill="#333"/>
      <path d="M144 168h24v16h-24zM232 168h24v16h-24z" fill="#444"/>
      <path d="M184 176h16v32h-16z" fill="#999"/>
      <path d="M168 224h64v16h-64z" fill="#777"/>
      <path d="M144 288l48 48h16l48-48v112H144z" fill="#888"/>
      <path d="M192 336h16v64h-16z" fill="#444"/>
    </svg>`;
    await sharp(Buffer.from(svg)).png().toFile(target);
  }
  return target;
}

export async function preparePortrait(config, root) {
  const fallback = await placeholder(root);
  const selected = config.photo?.path || fallback;
  let input;
  if (/^https:\/\//i.test(selected)) {
    const response = await fetch(selected, { signal: AbortSignal.timeout(20000) });
    if (!response.ok) throw new Error(`Photo request failed (${response.status}).`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 20_000_000) throw new Error('Photo must be smaller than 20 MB.');
    input = bytes;
  } else input = await readFile(resolve(root, selected));
  let pipeline = sharp(input).rotate();
  // Apply EXIF orientation before interpreting normalized crop coordinates.
  const oriented = await pipeline.toBuffer();
  const meta = await sharp(oriented).metadata();
  const crop = config.photo?.crop || {};
  const left = Math.max(0, Math.min(meta.width - 1, Math.floor((crop.left || 0) * meta.width)));
  const top = Math.max(0, Math.min(meta.height - 1, Math.floor((crop.top || 0) * meta.height)));
  const width = Math.max(1, Math.min(meta.width - left, Math.floor((crop.width ?? 1) * meta.width)));
  const height = Math.max(1, Math.min(meta.height - top, Math.floor((crop.height ?? 1) * meta.height)));
  const pixels = await sharp(oriented).extract({ left, top, width, height })
    .resize(40, 40, { fit: 'cover', position: sharp.strategy.attention })
    .ensureAlpha().raw().toBuffer();
  const hex = (config.photo?.background || '#ffffff').replace('#', '');
  const background = [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16));
  const tolerance = Number(config.photo?.backgroundTolerance ?? 28);
  const values = Array.from({ length: 1600 }, (_, index) => {
    const offset = index * 4;
    const rgb = [...pixels.subarray(offset, offset + 3)];
    const distance = Math.sqrt(rgb.reduce((sum, c, i) => sum + (c - background[i]) ** 2, 0) / 3);
    const empty = pixels[offset + 3] < 96 || distance < tolerance;
    const luma = .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
    return empty ? null : Math.max(0, Math.min(6, Math.round((1 - luma / 255) * 6)));
  });
  return { values, placeholder: selected.includes('avatar-placeholder') || selected === fallback };
}

function mix(a, b, amount) {
  const read = color => [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16));
  const aa = read(a), bb = read(b);
  return '#' + aa.map((value, i) => Math.round(value + (bb[i] - value) * amount).toString(16).padStart(2, '0')).join('');
}

function heading(h, number, label, title, y = 44) {
  return h.text(34, y, `${number} / ${label}`, { size: 14, fill: h.theme.secondary }) +
    h.text(34, y + 39, title, { size: 29 });
}

export function buildCoreCards(config, theme, h, portrait) {
  const duration = config.animation?.duration || 12;
  const { text, square, icon, esc } = h;
  const name = config.name.toUpperCase();
  const nameMatrix = nameGrid(name);
  const columns = Math.max(47, nameMatrix[0].length);
  const pitch = 16;
  const portraitShades = Array.from({ length: 7 }, (_, i) => mix(theme.squares[1], theme.squares[4], i / 6));
  let header = `<defs><clipPath id="name-clip"><rect x="396" y="102" width="794" height="148"/></clipPath><linearGradient id="light"><stop stop-color="${theme.text}" stop-opacity="0"/><stop offset=".5" stop-color="${theme.text}" stop-opacity=".5"/><stop offset="1" stop-color="${theme.text}" stop-opacity="0"/></linearGradient></defs>
    <style>.name-cell{animation:spell ${duration}s ease-in-out infinite backwards;animation-delay:var(--delay,0s);fill:var(--ink)}.noise{opacity:.18;animation:noise ${duration}s linear infinite}@keyframes noise{0%,3%{opacity:.7}15%,82%{opacity:.18}90%,100%{opacity:.7}}@keyframes spell{0%,3%{fill:var(--seed);opacity:.5}13%,82%{fill:var(--ink);opacity:1}90%,100%{fill:var(--seed);opacity:.5}}@media(prefers-reduced-motion:reduce){.name-cell{fill:var(--ink)!important;opacity:1!important}.noise{opacity:.18!important}}</style>`;
  header += `<rect x="27" y="27" width="337" height="366" rx="8" fill="none" stroke="${theme.border}"/>`;
  for (let row = 0; row < 40; row++) for (let col = 0; col < 40; col++) {
    const level = portrait.values[row * 40 + col];
    header += square(40 + col * 7.8, 40 + row * 7.8, 6.5,
      level === null ? theme.squares[0] : portraitShades[level],
      (row * .018 + col * .012));
  }
  header += text(41, 378, config.photo?.label || (portrait.placeholder ? 'PHOTO / ADD YOUR OWN' : 'PORTRAIT / 40 × 40'), { size: 12, fill: theme.secondary });
  header += square(400, 45, 9, theme.squares[3]) + text(420, 54, `@${config.username}`, { size: 16, fill: theme.secondary });
  header += text(1200, 54, 'BUILD. SHIP. REPEAT.', { size: 13, fill: theme.secondary, anchor: 'end' });
  const nameCells = [];
  for (let row = 0; row < 9; row++) for (let col = 0; col < columns; col++) {
    const bit = row > 0 && row < 8 && nameMatrix[row - 1][col] === 1;
    const seed = (col * 17 + row * 31 + col * row * 7) % 23;
    const seedFill = theme.squares[seed < 7 ? 1 : seed < 10 ? 2 : 0];
    header += `<rect x="${400 + col * pitch}" y="${104 + row * pitch}" width="12.8" height="12.8" rx="1.5" fill="${theme.squares[0]}"/>`;
    if (bit) nameCells.push(`<rect class="name-cell" x="${400 + col * pitch}" y="${104 + row * pitch}" width="12.8" height="12.8" rx="1.5" style="--delay:${(col * .025).toFixed(3)}s;--seed:${seedFill};--ink:${theme.squares[4]}"/>`);
    else if (seed < 10) header += `<rect class="noise" x="${400 + col * pitch}" y="${104 + row * pitch}" width="12.8" height="12.8" rx="1.5" fill="${seedFill}"/>`;
  }
  header += nameCells.join('');
  header += `<g clip-path="url(#name-clip)"><rect class="sweep" x="660" y="104" width="110" height="144" fill="url(#light)"/></g>`;
  h.wrap(config.role, 62).slice(0, 2).forEach((line, index) => { header += text(400, 292 + index * 28, line, { size: 19 }); });
  header += `<path d="M400 352h798" stroke="${theme.border}"/>`;
  header += icon('location', 400, 369, 17, theme.secondary) + text(428, 383, config.location, { size: 15, fill: theme.secondary });
  header += text(1200, 383, 'A LITTLE MORE EVERY DAY', { size: 12, fill: theme.secondary, anchor: 'end' });
  const cards = [{
    id: 'header', width: 1280, height: 420,
    title: `${config.name} — ${config.role}`,
    description: `A square avatar and pixel lettering for ${config.name}, @${config.username}, in ${config.location}.${portrait.placeholder ? ' Generic avatar placeholder; configure your photo.' : ''}`,
    body: header,
    text: [config.username, config.name, config.role, config.location, '@', 'PHOTO / ADD YOUR OWN', 'PORTRAIT / 40 × 40', 'BUILD. SHIP. REPEAT.', 'A LITTLE MORE EVERY DAY'].join(' '),
  }];

  let about = heading(h, '02', 'THE COMMIT LOG', 'A few things about me.');
  about += text(1245, 46, 'git log --graph --oneline', { size: 13, fill: theme.secondary, anchor: 'end' });
  const rowY = 153;
  const rowGap = 90;
  const aboutHeight = 174 + config.about.length * rowGap;
  const bottomY = rowY + (config.about.length - 1) * rowGap;
  about += `<path class="draw" pathLength="1" d="M56 ${rowY}V${bottomY}" stroke="${theme.squares[3]}" stroke-width="2" fill="none"/>
    <path class="draw" pathLength="1" d="M56 ${rowY + rowGap}h24v${rowGap}h-24" stroke="${theme.squares[1]}" stroke-width="2" fill="none"/>`;
  const aboutStrings = ['02 / THE COMMIT LOG', 'A few things about me.', 'git log --graph --oneline', '(HEAD -> main)', 'Every commit tells a story.'];
  config.about.forEach((entry, index) => {
    const y = rowY + index * rowGap;
    const hash = createHash('sha256').update(entry.message).digest('hex').slice(0, 7);
    const delay = index * .23;
    about += square(49, y - 8, 14, theme.squares[index === 0 ? 3 : 2], delay);
    about += `<g class="reveal" style="--delay:${delay}s">`;
    about += text(101, y + 5, hash, { size: 17, fill: theme.squares[4] });
    if (index === 0) about += text(199, y + 5, '(HEAD -> main)', { size: 14, fill: theme.squares[3] });
    about += text(1238, y + 5, entry.date || entry.label || '', { size: 14, fill: theme.secondary, anchor: 'end' });
    const lines = h.wrap(entry.message, 82);
    lines.slice(0, 2).forEach((line, lineIndex) => { about += text(101, y + 35 + lineIndex * 23, line, { size: 18 }); });
    about += '</g>';
    aboutStrings.push(hash, entry.message, entry.date || '', entry.label || '');
  });
  about += text(34, aboutHeight - 28, 'Every commit tells a story.', { size: 13, fill: theme.secondary });
  cards.push({ id: 'about', width: 1280, height: aboutHeight,
    title: 'About — a personal commit log', description: config.about.map(e => `${e.date}: ${e.message}`).join('. '),
    body: about, text: aboutStrings.join(' ') });

  const stackRows = Math.max(1, Math.ceil(config.stack.length / 8));
  const stackHeight = 144 + stackRows * 153;
  let stack = heading(h, '03', 'THE TOOLKIT', 'Tools I build with.');
  stack += text(1244, 46, `${String(config.stack.length).padStart(2, '0')} IN THE STACK`, { size: 13, fill: theme.secondary, anchor: 'end' });
  config.stack.forEach((tool, index) => {
    const item = typeof tool === 'string' ? { name: tool, icon: tool } : tool;
    const x = 34 + index % 8 * 153, y = 116 + Math.floor(index / 8) * 153;
    stack += `<g class="flip" style="--delay:${(index * .065).toFixed(3)}s">`;
    stack += `<rect x="${x}" y="${y}" width="141" height="141" rx="5" fill="${theme.squares[0]}" stroke="${theme.border}"/>`;
    stack += text(x + 11, y + 20, String(index + 1).padStart(2, '0'), { size: 10, fill: theme.secondary });
    stack += icon(item.icon || item.name, x + 51, y + 29, 39, theme.squares[4]);
    stack += text(x + 70.5, y + 102, item.name, { size: item.name.length > 13 ? 11 : 13, anchor: 'middle' });
    stack += '</g>';
  });
  cards.push({ id: 'stack', width: 1280, height: stackHeight,
    title: 'Development stack', description: config.stack.map(t => typeof t === 'string' ? t : t.name).join(', '),
    body: stack, text: `03 / THE TOOLKIT Tools I build with. IN THE STACK 0123456789 ${config.stack.map(t => typeof t === 'string' ? t : t.name).join(' ')}` });

  let footer = `<style>.push-done{opacity:1;animation:done ${duration}s linear infinite}.push-command{opacity:1}@keyframes done{0%,23%{opacity:0}28%,82%{opacity:1}89%,100%{opacity:0}}@media(prefers-reduced-motion:reduce){.push-done{opacity:1!important}}</style>`;
  footer += text(34, 52, '$', { size: 21, fill: theme.squares[3] });
  footer += text(60, 52, 'git push origin main', { size: 21 });
  for (let i = 0; i < 38; i++) footer += square(34 + i * 19, 83, 13, theme.squares[i > 29 ? 4 : 3], i * .046);
  footer += text(1245, 95, 'Everything up-to-date', { size: 17, fill: theme.secondary, anchor: 'end', className: 'push-done' });
  footer += text(34, 139, 'SMALL SQUARES. STEADY PROGRESS.', { size: 11, fill: theme.secondary });
  footer += text(1245, 139, `@${config.username}`, { size: 11, fill: theme.secondary, anchor: 'end' });
  cards.push({ id: 'footer', width: 1280, height: 164,
    title: 'git push origin main — Everything up-to-date',
    description: 'A row of squares fills as the push completes. Everything up-to-date.',
    body: footer, text: `$ git push origin main Everything up-to-date SMALL SQUARES. STEADY PROGRESS. @${config.username}` });
  return cards;
}
