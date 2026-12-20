import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import http from 'node:http';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createPreviewServer, resolveRequestPath } from '../profile/preview.mjs';
import { validateSvg } from '../profile/validate.mjs';

const validSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="630" height="300" viewBox="0 0 630 300">
<style>
@font-face { font-family: 'JetBrains Mono'; src: url(data:font/woff2;base64,d09GMg==) format('woff2'); }
@keyframes reveal { 0% { opacity: 0; } 20%, 90% { opacity: 1; } 100% { opacity: 0; } }
rect { animation: reveal 12s infinite; }
@media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
</style><rect width="10" height="10"/></svg>`;

test('SVG validation rejects malformed XML and incompatible dimensions', () => {
  assert.deepEqual(validateSvg(validSvg, 'stats-light.svg'), []);
  assert.ok(validateSvg(validSvg.replace('</svg>', ''), 'stats-light.svg').some(message => /XML/i.test(message)));
  assert.ok(validateSvg(validSvg.replace('viewBox="0 0 630 300"', 'viewBox="0 0 1280 300"'), 'stats-light.svg')
    .some(message => /viewBox/.test(message)));
  assert.ok(validateSvg(validSvg, 'header-dark.svg').some(message => /1280 × 420/.test(message)));
});

test('SVG validation rejects scripts, outside assets, and inaccessible motion', () => {
  assert.ok(validateSvg(validSvg.replace('</svg>', '<script>alert(1)</script></svg>')).some(message => /Disallowed/.test(message)));
  assert.ok(validateSvg(validSvg.replace('</svg>', '<image href="https://example.com/photo.jpg"/></svg>'))
    .some(message => /External reference/.test(message)));
  assert.ok(validateSvg(validSvg.replace('data:font/woff2;base64,d09GMg==', 'https://example.com/font.woff2'))
    .some(message => /External CSS/.test(message)));
  assert.ok(validateSvg(validSvg.replace('d09GMg==', 'dGVzdA==')).some(message => /font is not/.test(message)));
  assert.ok(validateSvg(validSvg.replace('animation: none', 'opacity: 1')).some(message => /reduced-motion/.test(message)));
});

test('preview paths reject traversal, malformed encoding, dotfiles, and Windows separators', () => {
  const root = path.resolve(os.tmpdir(), 'profile-preview');
  assert.equal(resolveRequestPath('/profile/cards/header-light.svg', root), path.join(root, 'profile/cards/header-light.svg'));
  for (const requestPath of ['/../private', '/%2e%2e/private', '/profile/../../private', '/.env',
    '/%5c..%5csecret', '/%00', '/%zz', '/C:/Windows']) {
    assert.equal(resolveRequestPath(requestPath, root), null, requestPath);
  }
});

function request(port, requestPath, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, path: requestPath, method }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString('utf8') }));
    });
    req.on('error', reject);
    req.end();
  });
}

test('preview serves both themes, generated SVGs, and useful missing-card responses without exposing source', async t => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'profile-preview-'));
  await mkdir(path.join(directory, 'profile', 'cards'), { recursive: true });
  await writeFile(path.join(directory, 'profile', 'cards', 'header-light.svg'), validSvg);
  await writeFile(path.join(directory, 'profile', 'config.json'), '{"private":"local configuration"}');
  const server = createPreviewServer({ projectRoot: directory });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(async () => {
    await new Promise(resolve => server.close(resolve));
    assert.equal(path.dirname(path.resolve(directory)), path.resolve(os.tmpdir()));
    assert.ok(path.basename(directory).startsWith('profile-preview-'));
    await rm(directory, { recursive: true, force: true });
  });
  const port = server.address().port;
  const page = await request(port, '/');
  assert.equal(page.status, 200);
  assert.ok(page.body.includes('header-light.svg') && page.body.includes('header-dark.svg'));
  const card = await request(port, '/profile/cards/header-light.svg');
  assert.equal(card.status, 200);
  assert.equal(card.body, validSvg);
  assert.ok(card.headers['content-type'].startsWith('image/svg+xml'));
  assert.equal((await request(port, '/profile/cards/header-light.svg', 'HEAD')).body, '');
  assert.equal((await request(port, '/profile/config.json')).status, 404);
  assert.equal((await request(port, '/%2e%2e/private')).status, 403);
  assert.equal((await request(port, '/', 'POST')).status, 405);
  const missing = await request(port, '/profile/cards/header-dark.svg');
  assert.equal(missing.status, 404);
  assert.match(missing.body, /npm run render/);
});
