import { defineConfig } from 'tsdown'

/**
 * The desktop shell ships one Node entry (`main`): the Electron main process.
 * Electron itself and everything not reachable from lib/types is external;
 * declarations come from `tsc -b` (dts: false), matching every package.
 */
export default defineConfig({
  entry: ['lib/types/main.js'],
  outDir: 'lib',
  format: ['esm'],
  platform: 'node',
  target: 'es2024',
  fixedExtension: false,
  dts: false,
  clean: false,
  external: ['electron'],
})
