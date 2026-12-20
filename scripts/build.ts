import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });

const result = await Bun.build({
  entrypoints: ['bin/cli.ts'],
  outdir: 'dist',
  target: 'node',
  format: 'esm',
  minify: true,
  packages: 'external',
});

if (!result.success) {
  console.error(result.logs);
  throw new Error('Build failed');
}

for (const output of result.outputs) {
  console.log(`${output.path} (${(output.size / 1024).toFixed(2)} KB)`);
}
