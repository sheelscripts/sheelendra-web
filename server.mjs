import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Local preview server for public/, the deployed site: every page is a
// folder with an index.html, so any static host can serve it as-is.
const siteDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'public');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.mjs': 'text/javascript; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.woff2': 'font/woff2',
};

const CACHEABLE_EXTENSIONS = new Set([
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.svg',
  '.ico',
  '.pdf',
  '.woff2',
]);

function sendFile(req, res, filePath, status = 200) {
  const stats = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  const etag = `"${stats.size.toString(16)}-${Math.floor(stats.mtimeMs).toString(16)}"`;
  const lastModified = stats.mtime.toUTCString();
  const cacheControl = CACHEABLE_EXTENSIONS.has(ext)
    ? 'public, max-age=86400'
    : 'no-cache';

  if (
    status === 200 &&
    (req.headers['if-none-match'] === etag ||
      req.headers['if-modified-since'] === lastModified)
  ) {
    res.writeHead(304, {
      ETag: etag,
      'Last-Modified': lastModified,
      'Cache-Control': cacheControl,
    });
    res.end();
    return;
  }

  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': stats.size,
    ETag: etag,
    'Last-Modified': lastModified,
    'Cache-Control': cacheControl,
  });

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    res.end('Internal server error');
  });
  stream.pipe(res);
}

const server = http.createServer((req, res) => {
  const requestUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  let decodedPath;

  try {
    decodedPath = decodeURIComponent(requestUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad request');
    return;
  }

  // Block path traversal and dotfiles (.git, .env, ...).
  const resolved = path.resolve(siteDir, decodedPath.replace(/^\/+/, ''));
  const insideSite = resolved === siteDir || resolved.startsWith(siteDir + path.sep);

  if (!insideSite || decodedPath.split('/').some((part) => part.startsWith('.'))) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  // /projects and /projects/ both serve projects/index.html.
  const candidates = [resolved, path.join(resolved, 'index.html')];
  const file = candidates.find((candidate) => fs.statSync(candidate, { throwIfNoEntry: false })?.isFile());

  if (file) {
    sendFile(req, res, file);
  } else {
    sendFile(req, res, path.join(siteDir, '404.html'), 404);
  }
});

server.listen(port, host, () => {
  console.log(`Server running at http://${host}:${port}`);
});
