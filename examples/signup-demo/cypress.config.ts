// The demo app's tests (cypress/e2e/signup.cy.ts) against the demo app (server.mjs), with real
// emails from QuickInbox. `npm run demo` starts the app and runs them.
//
// Needs QUICKINBOX_API_KEY, for a key of the whole team: the demo app sends its emails with the
// Send API, which a namespace key can't use. The app sends from your first active namespace on
// quickinbox.net, and the Send API refuses one whose name looks official ("security", "login",
// "billing"...): set QUICKINBOX_NAMESPACE to a namespace with a plain name then (on the Free
// plan, one with no domain of its own).
import { defineConfig } from 'cypress';
import { quickinboxPlugin } from '@quickinbox/cypress/plugin';

export default defineConfig({
  video: false,
  e2e: {
    baseUrl: 'http://127.0.0.1:3456',
    setupNodeEvents(on, config) {
      return quickinboxPlugin(on, config);
    },
  },
});
