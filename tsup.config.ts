import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, isAbsolute, join, relative } from 'node:path';
import { defineConfig } from 'tsup';

/** Source maps must hold no path of the machine that built them: every path becomes relative to the map. */
function relativeSourceMaps(dir: string): void {
  for (const name of readdirSync(dir).filter((file) => file.endsWith('.map'))) {
    const path = join(dir, name);
    const map = JSON.parse(readFileSync(path, 'utf8')) as { file?: string; sources?: string[]; sourceRoot?: string };
    if (map.file && isAbsolute(map.file)) map.file = basename(map.file);
    if (map.sourceRoot && isAbsolute(map.sourceRoot)) map.sourceRoot = '';
    map.sources = (map.sources ?? []).map((source) => (isAbsolute(source) ? relative(dir, source).split('\\').join('/') : source));
    writeFileSync(path, JSON.stringify(map));
  }
}

export default defineConfig([
  {
    // The commands: run in the browser, in Cypress's own bundle of your support file.
    entry: { index: 'src/index.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    clean: true,
    target: 'es2020',
    platform: 'browser',
  },
  {
    // The tasks: run in Node, in Cypress's config process. The QuickInbox client (the core of
    // @quickinbox/playwright) is bundled in, so the package has no dependencies of its own.
    entry: { plugin: 'src/plugin.ts' },
    format: ['esm', 'cjs'],
    dts: true,
    sourcemap: true,
    target: 'node20',
    platform: 'node',
    noExternal: ['@quickinbox/playwright'],
    async onSuccess() {
      relativeSourceMaps('dist');
    },
  },
]);
