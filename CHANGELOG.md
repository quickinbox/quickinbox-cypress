# Changelog

## 0.1.0

First release.

- `cy.quickinboxCreateInbox()`: a new, real inbox for each test, with the test's title (or your `label`) in its address, or a fixed address with `tag`. `cy.quickinboxGetInbox()` for an address you already use. A plain address works in place of the inbox in every command, and every command that takes an inbox also chains off one.
- `cy.quickinboxWaitForEmail()`, `cy.quickinboxWaitForCode()` and `cy.quickinboxWaitForLink()`, with filters on subject, sender and body (text or regular expressions). Each wait gives the next email that no earlier wait on the inbox gave, so a test can wait for a welcome email and then a code email in turn.
- One-time codes and verification links found in the email by themselves: codes in about 30 languages, skipping dates, prices, phone numbers and zip codes; links skipping logos, footers, social and unsubscribe links. Options for the code's length, codes with letters, your own pattern, and a link's text or host.
- The email itself as plain data: subject, sender, text, HTML, headers, links with their text, the code and the link, and `truncated` when QuickInbox kept only the start of a very long email. `cy.quickinboxGetEmails()` and `cy.quickinboxDeleteEmails()`.
- `cy.quickinboxExpectNoEmail()`: check that no (matching) email arrives.
- SMS: `cy.quickinboxGetPhone()`, then `cy.quickinboxWaitForSms()`, `cy.quickinboxWaitForSmsCode()`, `cy.quickinboxWaitForSmsLink()` and `cy.quickinboxGetSmsMessages()`.
- Two-factor (TOTP) codes: `cy.quickinboxTotpCode()`, from a secret or from an authenticator saved in QuickInbox.
- `cy.quickinboxSendEmail()`, through the QuickInbox Send API.
- The commands run as Cypress tasks, in Node: the API key (`QUICKINBOX_API_KEY`) never reaches the browser. A long wait answers the browser every 20 seconds that it is still running, so Cypress's task timeout never cuts it, and a wait whose test is gone stops by itself.
- A wait that gets nothing fails with a message that lists what did arrive and why it didn't fit; every failure is a `QuickInboxError` with a `code`.
- `since` takes a Date, a time in milliseconds, or an email's or text's `receivedAt` as a command yielded it (kept exact on QuickInbox's clock).
- Built on the client of @quickinbox/playwright 0.1.0, bundled in: no runtime dependencies. ESM and CommonJS, with TypeScript types for the commands and the plugin. Cypress 13 or newer, Node.js 20 or newer.
