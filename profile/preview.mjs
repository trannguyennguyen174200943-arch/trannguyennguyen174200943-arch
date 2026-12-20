import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
const THEMES = ['light', 'dark'];
const FULL_CARDS = new Set(['header', 'about', 'stack', 'streak', 'projects-heading', 'footer']);
const CARDS = [
  ['header', 'Profile header and pixel portrait'],
  ['about', 'About as a commit history'],
  ['stack', 'Tools and technologies'],
  ['stats', 'GitHub activity statistics'],
  ['languages', 'Repository languages'],
  ['streak', 'Contribution calendar and streaks'],
  ['projects-heading', 'Selected projects'],
  ...Array.from({ length: 4 }, (_, index) => [`project-${index + 1}`, `Featured project ${index + 1}`]),
  ...Array.from({ length: 4 }, (_, index) => [`link-${index + 1}`, `Profile link ${index + 1}`]),
  ['footer', 'Git push animation'],
];

function themePreview(theme) {
  const cards = CARDS.map(([id, alt]) => {
    const size = FULL_CARDS.has(id) ? 'full' : id.startsWith('link-') ? 'quarter' : 'half';
    return `<img class="card ${size}" src="/profile/cards/${id}-${theme}.svg" alt="${alt}, ${theme} theme" loading="${id === 'header' ? 'eager' : 'lazy'}" decoding="async">`;
  }).join('\n');
  return `<section class="theme-preview ${theme}" aria-label="${theme} theme">
    <div class="theme-label"><span class="theme-swatch"></span>${theme === 'light' ? 'Light' : 'Dark'} <span class="theme-detail">GitHub README · max 896 px</span></div>
    <div class="readme">${cards}</div>
  </section>`;
}

export function renderPreviewPage() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>Profile cards · local preview</title>
  <style>
    :root { color-scheme: dark; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; background: #100c0e; color: #fbf3ec; }
    * { box-sizing: border-box; }
    body { margin: 0; }
    .toolbar { max-width: 1872px; padding: 32px 24px 24px; margin: auto; display: flex; align-items: center; justify-content: space-between; gap: 24px; }
    .eyebrow { color: #ff7c78; text-transform: uppercase; font-size: 11px; letter-spacing: .18em; margin: 0 0 10px; }
    h1 { font-size: clamp(20px, 2vw, 27px); font-weight: 600; margin: 0; letter-spacing: -.06em; }
    .hint { color: #baa4a0; font-size: 12px; line-height: 1.7; margin: 10px 0 0; }
    code { color: #e6c7c1; }
    .controls { display: flex; padding: 5px; border: 1px solid #3f2b30; border-radius: 10px; gap: 3px; flex-shrink: 0; background: #1c1317; }
    button { appearance: none; border: 0; background: none; color: #baa4a0; font: inherit; font-size: 12px; padding: 10px 15px; cursor: pointer; border-radius: 6px; }
    button[aria-pressed="true"] { color: #fff4ee; background: #672127; }
    button:focus-visible { outline: 2px solid #ff8b86; outline-offset: 2px; }
    main { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); max-width: 1872px; padding: 0 24px 36px; gap: 24px; margin: auto; align-items: start; }
    .theme-preview { border: 1px solid var(--line); background: var(--canvas); border-radius: 12px; overflow: hidden; min-width: 0; }
    .theme-preview.light { --canvas: #fff; --line: #d1d9e0; --label: #57606a; --swatch: #e1141a; }
    .theme-preview.dark { --canvas: #0d1117; --line: #30363d; --label: #a0aab6; --swatch: #ff5a5e; }
    .theme-label { display: flex; gap: 9px; align-items: center; padding: 15px 16px; font-size: 12px; color: var(--label); border-bottom: 1px solid var(--line); text-transform: capitalize; }
    .theme-swatch { width: 8px; height: 8px; border-radius: 2px; background: var(--swatch); }
    .theme-detail { margin-left: auto; font-size: 10px; text-transform: none; }
    .readme { display: flex; flex-wrap: wrap; gap: 12px 2%; align-items: stretch; justify-content: space-between; width: 100%; max-width: 920px; padding: 12px; margin: auto; }
    .card { display: block; height: auto; object-fit: contain; align-self: start; }
    .full { width: 100%; }
    .half { width: 49%; }
    .quarter { width: 23%; }
    body[data-mode="light"] .theme-preview.dark, body[data-mode="dark"] .theme-preview.light { display: none; }
    body:not([data-mode="both"]) main { grid-template-columns: minmax(0, 920px); justify-content: center; }
    .note { color: #9d8888; font-size: 11px; line-height: 1.8; text-align: center; margin: 0 24px 28px; }
    @media(max-width: 1300px) { main { grid-template-columns: minmax(0, 920px); justify-content: center; } }
    @media(max-width: 600px) { .toolbar { align-items: flex-start; flex-direction: column; padding: 24px 14px 18px; gap: 18px; } main { padding: 0 8px 24px; gap: 16px; } .readme { padding: 8px; gap: 8px 2%; } .theme-detail { font-size: 8px; } .hint { font-size: 11px; } }
  </style>
</head>
<body data-mode="both">
  <header class="toolbar">
    <div>
      <p class="eyebrow">Local preview / animated SVG</p>
      <h1>A profile, one square at a time.</h1>
      <p class="hint">Edit <code>profile/config.json</code>, run <code>npm run render</code>, then refresh.</p>
    </div>
    <nav class="controls" aria-label="Preview theme">
      <button type="button" data-theme="light" aria-pressed="false">Light</button>
      <button type="button" data-theme="dark" aria-pressed="false">Dark</button>
      <button type="button" data-theme="both" aria-pressed="true">Both</button>
    </nav>
  </header>
  <main>${THEMES.map(themePreview).join('\n')}</main>
  <p class="note">Cards are loaded as images, just like on GitHub. Your operating system’s reduced-motion preference is respected.</p>
  <script>
    document.querySelectorAll('[data-theme]').forEach(button => {
      button.addEventListener('click', () => {
        document.body.dataset.mode = button.dataset.theme;
        document.querySelectorAll('[data-theme]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
      });
    });
  </script>
</body>
</html>`;
}

/** Reject paths outside the project before any filesystem access. */
export function resolveRequestPath(requestUrl, projectRoot = PROJECT_ROOT) {
  const encodedPath = String(requestUrl).split(/[?#]/, 1)[0];
  let pathname;
  try {
    pathname = decodeURIComponent(encodedPath);
  } catch {
    return null;
  }
  if (!pathname.startsWith('/') || pathname.includes('\0') || pathname.includes('\\') || pathname.includes(':')) return null;
  const segments = pathname.split('/');
  if (segments.some(segment => segment === '..' || segment.startsWith('.'))) return null;
  const root = path.resolve(projectRoot);
  const candidate = path.resolve(root, `.${pathname}`);
  const relative = path.relative(root, candidate);
  if (relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return candidate;
}

export function createPreviewServer({ projectRoot = PROJECT_ROOT } = {}) {
  return http.createServer(async (request, response) => {
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('X-Content-Type-Options', 'nosniff');
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      response.writeHead(405, { Allow: 'GET, HEAD', 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Method not allowed');
      return;
    }
    const requestPath = String(request.url).split(/[?#]/, 1)[0];
    if (requestPath === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(request.method === 'HEAD' ? undefined : renderPreviewPage());
      return;
    }
    const filename = resolveRequestPath(request.url, projectRoot);
    if (!filename) {
      response.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Forbidden');
      return;
    }
    // Only generated cards are needed by the browser. Config, source, and local data stay private.
    if (!/^\/profile\/cards\/[a-z0-9-]+-(?:light|dark)\.svg$/.test(requestPath)) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end('Not found');
      return;
    }
    try {
      if (!(await stat(filename)).isFile()) throw new Error('Not a file');
      const body = await readFile(filename);
      response.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Content-Length': body.length });
      response.end(request.method === 'HEAD' ? undefined : body);
    } catch (error) {
      response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      response.end(error.code === 'ENOENT' ? 'Card not found. Run npm run render first.' : 'Not found');
    }
  });
}

async function main() {
  const port = Number(process.env.PORT ?? 4173);
  const host = process.env.HOST ?? '127.0.0.1';
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be an integer from 1 to 65535.');
  const server = createPreviewServer();
  server.on('error', error => {
    console.error(`Preview could not start: ${error.message}`);
    process.exitCode = 1;
  });
  server.listen(port, host, () => {
    console.log(`Profile card preview: http://${host}:${port}`);
    console.log('Refresh after rendering. Press Ctrl+C to stop.');
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
