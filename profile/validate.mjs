import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOMParser } from '@xmldom/xmldom';

const PROJECT_ROOT = fileURLToPath(new URL('../', import.meta.url));
export const CARD_IDS = [
  'header', 'about', 'stack', 'stats', 'languages', 'streak', 'projects-heading',
  'project-1', 'project-2', 'project-3', 'project-4',
  'link-1', 'link-2', 'link-3', 'link-4', 'footer',
];
const THEMES = ['light', 'dark'];
const HALF_CARDS = new Set(['stats', 'languages', 'project-1', 'project-2', 'project-3', 'project-4']);

export function validateSvg(source, filename = 'card.svg') {
  const failures = [];
  const fail = message => failures.push(`${filename}: ${message}`);
  if (/<!DOCTYPE/i.test(source)) fail('DOCTYPE declarations are not allowed.');
  if (/<!ENTITY/i.test(source)) fail('Entity declarations are not allowed.');
  let document;
  try {
    document = new DOMParser({
      onError(level, message) {
        fail(`XML ${level}: ${message}`);
      },
    }).parseFromString(source, 'image/svg+xml');
  } catch (error) {
    fail(`Invalid XML: ${error.message}`);
    return failures;
  }
  const root = document.documentElement;
  if (!root || root.localName !== 'svg' || root.namespaceURI !== 'http://www.w3.org/2000/svg') {
    fail('Root must be an SVG element in the SVG namespace.');
    return failures;
  }
  const width = Number(root.getAttribute('width'));
  const height = Number(root.getAttribute('height'));
  const viewBox = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number);
  if (!(width > 0) || !(height > 0)) fail('Width and height must be positive numeric dimensions.');
  if (viewBox.length !== 4 || viewBox.some(value => !Number.isFinite(value)) ||
      viewBox[0] !== 0 || viewBox[1] !== 0 || viewBox[2] !== width || viewBox[3] !== height) {
    fail('viewBox must match 0 0 width height.');
  }
  const id = path.basename(filename).replace(/-(?:light|dark)\.svg$/, '');
  if (id === 'header' && (width !== 1280 || height !== 420)) fail('Header must be 1280 × 420.');
  if (HALF_CARDS.has(id) && width !== 630) fail('Half-width cards must be 630 px wide.');
  if (CARD_IDS.includes(id) && !HALF_CARDS.has(id) && !id.startsWith('link-') && width !== 1280) {
    fail('Full-width cards must be 1280 px wide.');
  }
  const styleElements = Array.from(document.getElementsByTagName('style'));
  const css = styleElements.map(element => element.textContent).join('\n');
  const embeddedFont = css.match(/@font-face\s*\{[^}]*src\s*:[^}]*url\(\s*['"]?data:(?:font\/[^;,]+|application\/[^;,]+);base64,([A-Za-z0-9+/=]+)/is);
  if (!embeddedFont) {
    fail('Missing a base64 font embedded in @font-face.');
  } else {
    const bytes = Buffer.from(embeddedFont[1], 'base64');
    const signature = bytes.subarray(0, 4).toString('hex');
    if (!['774f4632', '774f4646', '4f54544f', '00010000'].includes(signature)) {
      fail('Embedded font is not a recognized WOFF2, WOFF, OpenType, or TrueType payload.');
    }
  }
  if (!/@(?:-\w+-)?keyframes\s+[\w-]+/i.test(css)) fail('Missing CSS keyframe animation.');
  if (!/@media[^{]*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)/i.test(css) ||
      !/animation(?:-name)?\s*:\s*none/i.test(css)) {
    fail('Missing a reduced-motion override that disables animation.');
  }
  if (/:hover\b/i.test(css)) fail('Hover effects cannot be used inside GitHub image cards.');
  if (/@import\b/i.test(css)) fail('External CSS imports are not allowed.');
  for (const match of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gis)) {
    if (!/^(?:#|data:)/i.test(match[2].trim())) fail('External CSS asset URL is not allowed.');
  }
  for (const element of Array.from(document.getElementsByTagName('*'))) {
    const name = element.localName.toLowerCase();
    if (['script', 'foreignobject', 'iframe', 'object', 'embed', 'animate', 'animatetransform', 'animatemotion', 'set'].includes(name)) {
      fail(`Disallowed element <${element.tagName}>; use self-contained SVG and CSS animation.`);
    }
    for (let index = 0; index < element.attributes.length; index += 1) {
      const attribute = element.attributes.item(index);
      if (/^on/i.test(attribute.name)) fail(`Event handler ${attribute.name} is not allowed.`);
      if (attribute.localName === 'href' && !/^(?:#|data:)/i.test(attribute.value)) {
        fail(`External reference ${attribute.name} is not allowed.`);
      }
    }
  }
  return failures;
}

export function validateReadme(source, { unlinkedIds = [] } = {}) {
  const failures = [];
  // Only explicitly unconfigured contact cards may omit their surrounding link.
  const unlinked = new Set(unlinkedIds.filter(id => /^link-[1-4]$/.test(id)));
  const pictures = Array.from(source.matchAll(/<picture\b[^>]*>([\s\S]*?)<\/picture>/gi));
  if (pictures.length !== CARD_IDS.length) failures.push(`README.md: expected ${CARD_IDS.length} picture elements, found ${pictures.length}.`);
  for (const id of CARD_IDS) {
    const picturesForCard = pictures.filter(match => match[1].includes(`/${id}-light.svg`));
    if (picturesForCard.length !== 1) {
      failures.push(`README.md: ${id} must have exactly one picture element.`);
      continue;
    }
    const picture = picturesForCard[0];
    if (!picture[1].includes(`/${id}-dark.svg`) || !/prefers-color-scheme\s*:\s*dark/.test(picture[1])) {
      failures.push(`README.md: ${id} must switch to its dark SVG using prefers-color-scheme.`);
    }
    const image = picture[1].match(/<img\b[^>]*>/i)?.[0] ?? '';
    if (!/\balt\s*=\s*(["'])[^"']+\1/i.test(image)) failures.push(`README.md: ${id} needs nonempty image alt text.`);
    const expectedWidth = id.startsWith('link-') ? '23%' : HALF_CARDS.has(id) ? '49%' : '100%';
    if (!image.includes(`width="${expectedWidth}"`) && !image.includes(`width='${expectedWidth}'`)) {
      failures.push(`README.md: ${id} image width must be ${expectedWidth}.`);
    }
    if (id.startsWith('project-') || id.startsWith('link-')) {
      const before = source.slice(0, picture.index);
      const after = source.slice(picture.index + picture[0].length);
      const lastAnchor = Array.from(before.matchAll(/<\/?a\b[^>]*>/gi)).at(-1)?.[0] ?? '';
      const inAnchor = /^<a\b/i.test(lastAnchor);
      if (unlinked.has(id)) {
        if (inAnchor || /^\s*<\/a>/i.test(after)) {
          failures.push(`README.md: ${id} is not configured and must not have a surrounding link.`);
        }
        if (!before.trimEnd().endsWith(`<!-- ${id}: not configured -->`)) {
          failures.push(`README.md: ${id} needs a not-configured comment directly before its picture.`);
        }
        continue;
      }
      if (!inAnchor || !/\bhref\s*=\s*["'][^"']+["']/i.test(lastAnchor) || !/^\s*<\/a>/i.test(after)) {
        failures.push(`README.md: ${id} needs its own surrounding link.`);
      }
    }
  }
  return failures;
}

export async function validateProject(projectRoot = PROJECT_ROOT) {
  const failures = [];
  const cardsDirectory = path.join(projectRoot, 'profile', 'cards');
  let files;
  try {
    files = await readdir(cardsDirectory);
  } catch {
    return ['profile/cards is missing. Run npm run render first.'];
  }
  const expected = CARD_IDS.flatMap(id => THEMES.map(theme => `${id}-${theme}.svg`));
  const svgFiles = files.filter(filename => filename.endsWith('.svg'));
  for (const filename of svgFiles) {
    if (!expected.includes(filename)) failures.push(`Unexpected SVG card: ${filename}`);
  }
  const results = await Promise.all(expected.map(async filename => {
    try {
      const source = await readFile(path.join(cardsDirectory, filename), 'utf8');
      return validateSvg(source, filename);
    } catch (error) {
      return [`${filename}: ${error.code === 'ENOENT' ? 'Missing expected SVG.' : error.message}`];
    }
  }));
  failures.push(...results.flat());
  let unlinkedIds = [];
  try {
    const config = JSON.parse(await readFile(path.join(projectRoot, 'profile', 'config.json'), 'utf8'));
    unlinkedIds = (config.links ?? []).flatMap((link, index) => link.url === null ? [`link-${index + 1}`] : []);
  } catch (error) {
    failures.push(`profile/config.json: ${error.message}`);
  }
  try {
    failures.push(...validateReadme(await readFile(path.join(projectRoot, 'README.md'), 'utf8'), { unlinkedIds }));
  } catch (error) {
    failures.push(`README.md: ${error.message}`);
  }
  return failures;
}

async function main() {
  const failures = await validateProject();
  if (failures.length) {
    console.error(`Validation failed (${failures.length}):\n${failures.map(item => `  - ${item}`).join('\n')}`);
    process.exitCode = 1;
    return;
  }
  console.log('Validated 32 SVG cards: XML, dimensions, embedded fonts, CSS motion, and self-contained assets.');
  console.log('Validated README: 16 theme-aware pictures, alt text, widths, and individual project/link targets.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
