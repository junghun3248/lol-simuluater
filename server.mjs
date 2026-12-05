import { createServer } from 'node:http';
import { patchPreview } from './src/patch-preview.mjs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), 'public');
const mime = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };
const port = Number(process.env.PORT ?? 3000);
const srv = createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const { pathname } = url;
  if (pathname === '/api/patch' || pathname.startsWith('/api/patch/')) {
    return patchPreview(url, res);
  }
  const filename = pathname === '/' ? 'index.html' : decodeURIComponent(pathname).replace(/^\/+/, '');
  const path = resolve(root, normalize(filename));
  if (!(path === root || path.startsWith(root + sep))) { res.writeHead(403).end('Forbidden'); return; }
  try { const data = await readFile(path); res.writeHead(200, {'content-type': mime[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-cache'}); res.end(data); }
  catch { res.writeHead(404).end('Not found'); }
});
srv.listen(port, () => console.log(`MOBA Strategy Lab: http://localhost:${port}`));
