import * as logos from 'simple-icons';

export const esc = (value = '') => String(value)
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
  .replaceAll('"', '&quot;').replaceAll("'", '&apos;');

export function wrap(value, maxChars = 46) {
  const lines = [];
  let current = '';
  for (const word of String(value).split(/\s+/)) {
    if (current && `${current} ${word}`.length > maxChars) {
      lines.push(current);
      current = word;
    } else current += `${current ? ' ' : ''}${word}`;
  }
  if (current) lines.push(current);
  return lines;
}

const aliases = {
  'node.js': 'nodedotjs', nodejs: 'nodedotjs', 'next.js': 'nextdotjs',
  'vue.js': 'vuedotjs', 'c++': 'cplusplus', 'c#': 'csharp',
  'html': 'html5', 'css': 'css', email: 'mail', 'vs code': 'visualstudiocode',
};
const logoMap = new Map(Object.values(logos)
  .filter(value => value && typeof value === 'object' && value.path)
  .flatMap(value => [[value.slug, value], [value.title.toLowerCase(), value]]));

export function helpersFor(theme) {
  const text = (x, y, value, options = {}) => {
    const { size = 18, fill = theme.text, weight = 400, anchor = 'start',
      className = '', extra = '' } = options;
    return `<text x="${x}" y="${y}" font-size="${size}" fill="${esc(fill)}" font-weight="${weight}" text-anchor="${anchor}"${className ? ` class="${esc(className)}"` : ''} ${extra}>${esc(value)}</text>`;
  };
  const square = (x, y, size, fill, delay = 0, extra = '') =>
    `<rect class="cell" x="${x}" y="${y}" width="${size}" height="${size}" rx="${Math.min(2, size * 0.13)}" fill="${esc(fill)}" style="--delay:${Number(delay).toFixed(3)}s" ${extra}/>`;
  const icon = (name, x, y, size, color = theme.text) => {
    const normalized = String(name).toLowerCase();
    const logo = logoMap.get(aliases[normalized] || normalized.replaceAll(' ', '')) || logoMap.get(normalized);
    if (logo) return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="${esc(color)}"><path d="${logo.path}"/></svg>`;
    let path = 'M5 3h14v18H5z M9 8l-3 4 3 4 M15 8l3 4-3 4';
    if (normalized === 'email' || normalized === 'mail') path = 'M2 5h20v14H2z M2 5l10 8L22 5';
    if (normalized === 'linkedin') path = 'M3 9v12 M3 3v1 M9 21V9 M9 14c0-7 12-7 12 0v7';
    if (normalized === 'location') path = 'M5 3h14v12l-7 7-7-7z M9 7h6v6H9z';
    return `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${esc(color)}" stroke-width="1.7" stroke-linecap="square" stroke-linejoin="miter"><path d="${path}"/></svg>`;
  };
  const label = (x, y, value) => text(x, y, value, { size: 15, fill: theme.secondary });
  return { esc, text, square, icon, label, wrap, theme };
}

export function animationCSS(duration) {
  return `
    text{font-family:JetBrainsMono,monospace;font-variant-ligatures:none}
    .cell,.reveal,.flip,.rise{transform-box:fill-box;transform-origin:center;animation:build ${duration}s ease-in-out infinite backwards;animation-delay:var(--delay,0s)}
    .flip{animation-name:flip}
    .rise{transform-origin:center bottom}
    .draw{stroke-dasharray:1;stroke-dashoffset:0;animation:draw ${duration}s ease-in-out infinite}
    .sweep{opacity:0;animation:sweep ${duration}s ease-in-out infinite}
    @keyframes build{0%,2%{opacity:0;transform:scale(.35)}8%,82%{opacity:1;transform:scale(1)}89%,100%{opacity:0;transform:scale(.65)}}
    @keyframes flip{0%,2%{opacity:0;transform:scaleX(.08)}9%,82%{opacity:1;transform:scaleX(1)}89%,100%{opacity:0;transform:scaleX(.08)}}
    @keyframes draw{0%{stroke-dashoffset:1}18%,82%{stroke-dashoffset:0}92%,100%{stroke-dashoffset:1}}
    @keyframes sweep{0%,23%{opacity:0;transform:translateX(-680px)}28%{opacity:.28}43%{opacity:0;transform:translateX(680px)}100%{opacity:0}}
    @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}.cell,.reveal,.flip,.rise{opacity:1!important;transform:none!important}.draw{stroke-dashoffset:0!important}.sweep{opacity:0!important}}
  `;
}

export function documentSVG(card, theme, font, duration) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${card.width}" height="${card.height}" viewBox="0 0 ${card.width} ${card.height}" role="img" aria-labelledby="title desc">
  <title id="title">${esc(card.title)}</title>
  <desc id="desc">${esc(card.description)}</desc>
  <defs><style>
    @font-face{font-family:JetBrainsMono;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:100 900;font-style:normal}
    ${animationCSS(duration)}
  </style></defs>
  <rect x=".5" y=".5" width="${card.width - 1}" height="${card.height - 1}" rx="14" fill="${theme.card}" stroke="${theme.border}"/>
  ${card.body}
</svg>
`;
}
