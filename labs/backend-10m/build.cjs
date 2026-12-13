// Rebuilds the two frozen bundles from the repository's own source (run from this folder after `npm install` at the repo root).
const path = require('node:path'), fs = require('node:fs');
const root = path.resolve(__dirname, '../..');
const esbuild = require(path.join(root, 'node_modules/esbuild'));
const full = fs.readFileSync(path.join(__dirname, 'entry.ts'), 'utf8').replaceAll("'./", "'" + root + '/');
const lines = full.trimEnd().split('\n');
const common = { bundle: true, platform: 'node', minify: true, legalComments: 'eof', tsconfig: path.join(root, 'tsconfig.json'), logLevel: 'error' };
esbuild.buildSync({ ...common, stdin: { contents: lines.slice(0, -2).join('\n'), loader: 'ts', resolveDir: root }, outfile: path.join(__dirname, 'backend.cjs') });
esbuild.buildSync({ ...common, stdin: { contents: full, loader: 'ts', resolveDir: root }, outfile: path.join(__dirname, 'adapters.cjs') });
console.log('Rebuilt backend.cjs and adapters.cjs from', root);
