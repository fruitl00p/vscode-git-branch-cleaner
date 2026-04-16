import * as esbuild from 'esbuild';

const production = process.argv.includes('--production');

await esbuild.build({
  entryPoints: ['src/extension.ts'],
  bundle: true,
  outfile: 'out/extension.mjs',
  external: ['vscode'],
  format: 'esm',
  platform: 'node',
  target: 'node20',
  sourcemap: !production,
  minify: production,
});
