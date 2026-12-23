// The commands against the real QuickInbox API. Needs QUICKINBOX_API_KEY (a key of the whole
// team: the tests send 2 emails with the Send API, which count toward your plan's sends).
// `npm run test:live` builds the package and runs them.
import { defineConfig } from 'cypress';
import { quickinboxPlugin } from './dist/plugin.js';

export default defineConfig({
  video: false,
  screenshotOnRunFailure: false,
  e2e: {
    specPattern: 'cypress/live/**/*.cy.ts',
    supportFile: 'cypress/support/e2e.ts',
    setupNodeEvents(on, config) {
      return quickinboxPlugin(on, config, { timeout: 90_000 });
    },
  },
});
