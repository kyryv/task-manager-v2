// Loader for the tests: a module that is imported with "?d=NAME" belongs to one pretended device. Everything it imports
// belongs to the same device. It sees the clock, storage and page of that device (device.mjs) instead of the real ones,
// and firebase.mjs instead of the Firebase library.
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const OWN = 'localStorage, navigator, document, location, setTimeout, clearTimeout, setInterval, clearInterval, requestAnimationFrame, addEventListener, removeEventListener, Date, Math';
const deviceOf = (url) => (url && url.includes('?') ? new URL(url).searchParams.get('d') : null);
export async function resolve(specifier, context, next) {
  const d = deviceOf(context.parentURL);
  if (specifier.startsWith('https://www.gstatic.com/firebasejs/')) return { url: new URL(`./firebase.mjs?d=${d}`, import.meta.url).href, shortCircuit: true };
  const found = await next(specifier, context);
  if (!d || !found.url.startsWith('file:') || deviceOf(found.url)) return found;
  const url = new URL(found.url); url.searchParams.set('d', d);
  return { ...found, url: url.href };
}
export async function load(url, context, next) {
  const d = deviceOf(url);
  if (!d || url.includes('/tests/fake/')) return next(url, context);
  const source = await readFile(fileURLToPath(new URL(url.split('?')[0])), 'utf8');
  return { format: 'module', shortCircuit: true, source: `const { ${OWN} } = globalThis.__devices[${JSON.stringify(d)}]; ${source}` };
}
