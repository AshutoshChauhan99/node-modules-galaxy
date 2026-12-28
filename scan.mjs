// Turns any project into a galaxy:  node scan.mjs /path/to/your/project
// Only package names and file counts are written. No paths, no code.
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] ?? '.');
const nm = path.join(root, 'node_modules');
if (!fs.existsSync(nm)) {
  console.error(`No node_modules in ${root}. Run npm install there first.`);
  process.exit(1);
}

// Output of native builds, caches: not something npm installed.
const isBuildOutput = (rel) => /(^|\/)(android\/(.*\/)?(build|\.cxx|\.gradle)|\.cache|\.vite|\.bin)(\/|$)/.test(rel);
const JS = /\.(js|mjs|cjs|jsx)$/;
const TS = /\.(ts|tsx|mts|cts)$/;

const packages = new Map();
(function walk(dir, rel) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name;
    if (e.isSymbolicLink() || isBuildOutput(r)) continue;
    if (e.isDirectory()) { walk(path.join(dir, e.name), r); continue; }
    const i = r.lastIndexOf('node_modules/');
    const parts = (i < 0 ? r : r.slice(i + 13)).split('/');
    if (parts.length < 2) continue;
    const name = parts[0][0] === '@' ? `${parts[0]}/${parts[1]}` : parts[0];
    const p = packages.get(name) ?? [name, 0, 0, 0];
    p[JS.test(e.name) ? 1 : TS.test(e.name) ? 2 : 3]++;
    packages.set(name, p);
  }
})(nm, '');

let mine = 0;
const src = ['src', 'app', 'lib'].map((d) => path.join(root, d)).find((d) => fs.existsSync(d));
if (src) (function count(d) {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    if (e.name === 'node_modules' || e.isSymbolicLink()) continue;
    if (e.isDirectory()) count(path.join(d, e.name)); else mine++;
  }
})(src);

const list = [...packages.values()].sort((a, b) => b[1] + b[2] + b[3] - (a[1] + a[2] + a[3]));
const files = list.reduce((n, p) => n + p[1] + p[2] + p[3], 0);
fs.writeFileSync(new URL('./data.js', import.meta.url),
  `// [package, js files, ts files, other files]\nwindow.GALAXY=${JSON.stringify({ files, mine, packages: list })};\n`);
console.log(`${files.toLocaleString('en-US')} files in ${list.length} packages. Your own code: ${mine} files.`);
