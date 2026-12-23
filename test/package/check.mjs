// Checks the package the way npm users get it: packs it, installs the tarball in a new project
// with a given Cypress, and runs the commands' Cypress tests there against the stand-in server.
//
//   node test/package/check.mjs [cypress version] [esm|cjs] [--out <folder>]
//
// Defaults: the Cypress this repository uses, and esm. `esm` makes a project with
// "type": "module" (the config loads dist/plugin.js); `cjs` one without (dist/plugin.cjs).
// `--out` keeps the checked tarball in that folder (the release workflow publishes it).
// Run `npm run build` first.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const installed = JSON.parse(readFileSync(join(root, 'node_modules/cypress/package.json'), 'utf8')).version;
const args = process.argv.slice(2);
const outAt = args.indexOf('--out');
const out = outAt === -1 ? undefined : args.splice(outAt, 2)[1];
if (outAt !== -1 && !out) throw new Error('--out needs a folder.');
const cypressVersion = args[0] || installed;
const kind = args[1] || 'esm';
if (kind !== 'esm' && kind !== 'cjs') throw new Error(`The kind of project is esm or cjs, not ${kind}.`);
const run = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: 'inherit', shell: process.platform === 'win32' });

const work = mkdtempSync(join(tmpdir(), `quickinbox-cypress-${cypressVersion}-${kind}-`));
try {
  const tarball = execFileSync('npm', ['pack', '--silent', '--pack-destination', work], { cwd: root, encoding: 'utf8' }).trim().split('\n').pop();
  const files = JSON.parse(execFileSync('npm', ['pack', '--dry-run', '--json'], { cwd: root, encoding: 'utf8' }))[0].files.map((file) => file.path);
  for (const unwanted of files.filter((path) => !/^(dist\/|README\.md$|CHANGELOG\.md$|LICENSE$|package\.json$)/.test(path))) {
    throw new Error(`The package holds a file it shouldn't: ${unwanted}`);
  }
  console.log(`Packed ${tarball}: ${files.length} files. Testing with Cypress ${cypressVersion} (${kind}) in ${work}`);

  writeFileSync(join(work, 'package.json'), JSON.stringify({ name: 'check', private: true, ...(kind === 'esm' ? { type: 'module' } : {}) }, null, 2));
  writeFileSync(
    join(work, 'tsconfig.json'),
    JSON.stringify({ compilerOptions: { target: 'ES2022', module: kind === 'esm' ? 'ESNext' : 'CommonJS', moduleResolution: kind === 'esm' ? 'Bundler' : 'Node10', strict: true, skipLibCheck: true, types: ['cypress', 'node'], lib: ['ES2022', 'DOM'], esModuleInterop: true }, include: ['**/*.ts'] }, null, 2),
  );
  run('npm', ['install', '--no-audit', '--no-fund', '--save-dev', join(work, tarball), `cypress@${cypressVersion}`, 'typescript@5', '@types/node@22'], work);

  cpSync(join(root, 'test/support/mock-server.ts'), join(work, 'mock-server.ts'));
  cpSync(join(root, 'cypress/e2e'), join(work, 'cypress/e2e'), { recursive: true });
  const spec = join(work, 'cypress/e2e/commands.cy.ts');
  writeFileSync(spec, readFileSync(spec, 'utf8').replace("from '../../dist/index.js'", "from '@quickinbox/cypress'"));
  mkdirSync(join(work, 'cypress/support'), { recursive: true });
  writeFileSync(join(work, 'cypress/support/e2e.ts'), "import '@quickinbox/cypress';\n");
  const config = readFileSync(join(root, 'cypress.config.ts'), 'utf8')
    .replace("from './dist/plugin.js'", "from '@quickinbox/cypress/plugin'")
    .replace("from './test/support/mock-server.js'", kind === 'esm' ? "from './mock-server.js'" : "from './mock-server'");
  writeFileSync(join(work, 'cypress.config.ts'), config);

  // The types: the commands in the specs, and the plugin in the config.
  run('npx', ['tsc', '--noEmit', '-p', '.'], work);
  // The entry points load in plain Node, the way the config process loads them.
  const probe = kind === 'esm'
    ? "import('@quickinbox/cypress/plugin').then((m) => { if (typeof m.quickinboxPlugin !== 'function') process.exit(1); console.log('ESM plugin entry: ok'); })"
    : "const m = require('@quickinbox/cypress/plugin'); if (typeof m.quickinboxPlugin !== 'function') process.exit(1); console.log('CommonJS plugin entry: ok');";
  run(process.execPath, ['-e', probe], work);
  run('npx', ['cypress', 'run'], work);
  if (out) {
    mkdirSync(out, { recursive: true });
    cpSync(join(work, tarball), join(out, tarball));
    console.log(`Kept ${join(out, tarball)}`);
  }
  console.log(`Package check passed with Cypress ${cypressVersion} (${kind}).`);
} finally {
  rmSync(work, { recursive: true, force: true });
}
