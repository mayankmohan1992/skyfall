import * as esbuild from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';

// 1. minified, self-contained IIFE (three.js bundled in)
await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['chrome110'],
  outfile: 'dist/bundle.min.js',
  minify: true,
  legalComments: 'none',
  logLevel: 'warning',
});

const js = readFileSync('dist/bundle.min.js', 'utf8').replace(/<\/script>/g, '<\\/script>');
const html = readFileSync('dev.html', 'utf8');
const css = readFileSync('src/shell.css', 'utf8');

const out = html
  .replace('<link rel="stylesheet" href="./src/shell.css">', () => `<style>${css}</style>`)
  .replace('<script src="./bundle.js"></script>', () => `<script>\n${js}\n</script>`);

writeFileSync('SKYFALL.html', out);
writeFileSync('docs/index.html', out);
const kb = (Buffer.byteLength(out) / 1024).toFixed(0);
console.log(`SKYFALL.html + docs/index.html written — ${kb} KB, fully self-contained`);
