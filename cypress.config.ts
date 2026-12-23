// The package's own Cypress tests: the commands, against a stand-in QuickInbox server on this
// machine (no API key, no network). `npm run test:cypress` builds the package and runs them.
import { defineConfig } from 'cypress';
import { _timing, quickinboxPlugin } from './dist/plugin.js';
import { MockQuickInbox, TEST_KEY, totp } from './test/support/mock-server.js';

export default defineConfig({
  video: false,
  screenshotOnRunFailure: false,
  e2e: {
    specPattern: 'cypress/e2e/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    async setupNodeEvents(on, config) {
      const mock = new MockQuickInbox();
      await mock.start();
      // Short slices, so the tests see a long task answer "still running" and get asked again.
      _timing.sliceMs = 1500;
      on('task', {
        'mock:receive': ({ address, email, delayMs }: { address: string; email: Record<string, unknown>; delayMs?: number }) => {
          if (delayMs) mock.receiveLater(delayMs, address, email);
          else mock.receive(address, email);
          return null;
        },
        'mock:addNumber': (phone: string) => mock.addNumber(phone).id,
        'mock:sms': ({ numberId, from, body, delayMs }: { numberId: number; from: string; body: string; delayMs?: number }) => {
          mock.sendSms(numberId, from, body, delayMs ?? 0);
          return null;
        },
        'mock:totp': (secret: string) => totp(secret, Date.now()),
        'mock:requests': () => mock.requests.length,
      });
      return quickinboxPlugin(on, config, { apiKey: TEST_KEY, baseUrl: mock.url, namespace: 'acme7x', pollInterval: 200, timeout: 8000 });
    },
  },
});
