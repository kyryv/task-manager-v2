// Tiny static server for local testing: node tools/serve.mjs  →  http://localhost:5173/?demo
// (Sign-in only works on kyryv.github.io unless localhost is added to the Firebase API key; ?demo needs no sign-in.)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..', 'docs');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.json': 'application/json', '.png': 'image/png' };
const port = +(process.env.PORT || 5173);
createServer(async (req, res) => {
  const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname)).replace(/^([\\/])+/, '');
  if (path.startsWith('..')) { res.writeHead(403).end(); return; }
  const file = join(root, path.endsWith('/') || !path ? join(path, 'index.html') : path);
  let body;
  try { body = await readFile(file); } catch { res.writeHead(404).end('Not found'); return; }
  // The real worker would keep showing the old files after an edit. So here it is an empty one; for the real one: SW=1
  if (path === 'sw.js' && !process.env.SW) body = `${/^const VERSION = .*$/m.exec(body)[0]}\nself.addEventListener('install', () => self.skipWaiting());\nself.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));\n`;
  res.writeHead(200, { 'content-type': types[extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(body);
}).listen(port, () => console.log(`Serving docs/ on http://localhost:${port}/?demo`));
