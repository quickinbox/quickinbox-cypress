// `npm run demo`: starts the demo app (examples/signup-demo/server.mjs), runs its Cypress tests
// against it, and stops it. Needs QUICKINBOX_API_KEY (see examples/signup-demo/cypress.config.ts).
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const demo = fileURLToPath(new URL('../examples/signup-demo/', import.meta.url));
const app = spawn(process.execPath, ['server.mjs'], { cwd: demo, env: { ...process.env, PORT: '3456' }, stdio: ['ignore', 'inherit', 'inherit'] });

async function ready() {
  for (let i = 0; i < 100; i++) {
    if (app.exitCode !== null) throw new Error(`The demo app stopped (exit code ${app.exitCode}).`);
    try {
      if ((await fetch('http://127.0.0.1:3456/')).ok) return;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('The demo app did not start within 10 seconds.');
}

let code = 1;
try {
  await ready();
  const cypress = spawn('npx', ['cypress', 'run', '--project', demo, ...process.argv.slice(2)], { stdio: 'inherit', shell: process.platform === 'win32' });
  code = await new Promise((resolve) => cypress.on('exit', (exit) => resolve(exit ?? 1)));
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
} finally {
  app.kill();
}
process.exit(code);
