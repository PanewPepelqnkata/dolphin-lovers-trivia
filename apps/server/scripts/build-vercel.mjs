import { build } from 'esbuild';

/**
 * Vercel's Node/Fastify detection copies the TypeScript entry to /var/task/index.js
 * without transpiling ESM imports, and ships no `type: module` marker, so Node
 * fails with "Cannot use import statement outside a module".
 *
 * To make the runtime deterministic we prebuild a single CommonJS bundle here and
 * let the committed `index.js` shim at the service root require it.
 */
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: 'dist/index.cjs',
  external: ['pg-native', 'bufferutil', 'utf-8-validate'],
  logLevel: 'warning',
});
