// Builds `dist/`: one module without dependencies, and its types.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
await build({ entryPoints: ['src/index.ts'], outfile: 'dist/index.js', bundle: true, format: 'esm', target: 'es2020', charset: 'utf8', minifySyntax: true, logLevel: 'warning' });
execFileSync('npx', ['tsc', '--emitDeclarationOnly', '--outDir', 'dist'], { stdio: 'inherit' });
rmSync('dist/data.d.ts', { force: true });
