import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.join(rootDir, 'dist');
const publicDir = path.join(rootDir, 'public');
const tscBin = path.join(rootDir, 'node_modules', '.bin', 'tsc');

// 1. Clean previous output
fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

// 2. Compile TypeScript directly to native browser ES modules in dist/js
execFileSync(tscBin, ['-p', path.join(rootDir, 'tsconfig.json')], {
  cwd: rootDir,
  stdio: 'inherit',
});

// 3. Copy HTML, CSS, and static public assets
fs.copyFileSync(path.join(rootDir, 'index.html'), path.join(distDir, 'index.html'));
fs.copyFileSync(path.join(rootDir, 'src', 'styles.css'), path.join(distDir, 'styles.css'));

if (fs.existsSync(publicDir)) {
  fs.cpSync(publicDir, distDir, {
    recursive: true,
    force: true,
    filter: (source) => !source.includes(`${path.sep}assets${path.sep}aistudio`),
  });
}
