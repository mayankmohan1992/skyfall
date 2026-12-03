import * as esbuild from 'esbuild';
const dev = process.argv.includes('--dev');
await esbuild.build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: ['chrome120'],
  outfile: 'bundle.js',
  minify: !dev,
  sourcemap: dev,
  logLevel: 'info',
  loader: { '.glsl': 'text' },
});
console.log('built bundle.js');
