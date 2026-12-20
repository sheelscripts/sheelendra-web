import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

// Local preview of public/, the deployed site. Every page is a folder with an
// index.html, so any static host (Vercel in production) serves it as-is.
const siteDir = path.join(import.meta.dirname, 'public');
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '0.0.0.0';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.pdf': 'application/pdf',
};

function send(res, file, status = 200) {
  res.writeHead(status, {
    'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream',
    // Revalidate every time, so edits show on the next reload.
    'Cache-Control': 'no-cache',
  });
  fs.createReadStream(file).pipe(res);
}

function reply(res, status, text) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(text);
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return reply(res, 400, 'Bad request');
  }

  // Block path traversal and dotfiles (.git, .env, ...).
  const resolved = path.resolve(siteDir, `.${urlPath}`);
  const inside = resolved === siteDir || resolved.startsWith(siteDir + path.sep);
  if (!inside || urlPath.split('/').some((part) => part.startsWith('.'))) {
    return reply(res, 403, 'Forbidden');
  }

  // /projects and /projects/ both serve projects/index.html.
  const file = [resolved, path.join(resolved, 'index.html')].find((candidate) =>
    fs.statSync(candidate, { throwIfNoEntry: false })?.isFile(),
  );

  if (file) {
    send(res, file);
  } else {
    send(res, path.join(siteDir, '404.html'), 404);
  }
});

server.listen(port, host, () => console.log(`Server running at http://${host}:${port}`));
