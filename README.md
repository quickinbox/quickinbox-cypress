# @quickinbox/cypress

**Test signup, login and password-reset emails in Cypress.** Every test gets its own real inbox. Wait for the email, then type the one-time code or open the verification link.

[![npm](https://img.shields.io/npm/v/@quickinbox/cypress)](https://www.npmjs.com/package/@quickinbox/cypress)
[![CI](https://github.com/quickinbox/quickinbox-cypress/actions/workflows/ci.yml/badge.svg)](https://github.com/quickinbox/quickinbox-cypress/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

```ts
it('signs up with the emailed code', () => {
  cy.quickinboxCreateInbox().then((inbox) => {
    cy.visit('/signup');
    cy.get('#email').type(inbox.address); // a new, real address for this test
    cy.contains('button', 'Sign up').click();

    cy.quickinboxWaitForCode(inbox).then((code) => { // waits for the email, then finds the code in it
      cy.get('#code').type(code);
    });
    cy.contains('button', 'Verify').click();
    cy.contains('Welcome');
  });
});
```

- **A real inbox for every test.** Addresses never clash, so specs run in parallel, on as many machines as you like.
- **Waits for you.** No `cy.wait(10000)`. A wait that gets nothing ends with a clear message that lists what did arrive.
- **Finds the code or the link by itself.** It skips dates, prices, phone numbers, zip codes and unsubscribe links, and it reads codes in about 30 languages, from English, Spanish and German to Arabic, Hindi, Chinese and Japanese.
- **The email itself** when you need it: subject, sender, text, HTML, headers, links.
- **SMS codes and 2FA (TOTP) codes** from the same package.
- **Your API key stays in Node.** The commands run as Cypress tasks: the key is never sent to the browser, so it can't end up in a screenshot, a video or the app under test.
- **Works with any email provider** your app uses: SES, SendGrid, Postmark, Mailgun, Resend, SMTP.
- **Works on the free QuickInbox plan.** TypeScript types included, no runtime dependencies.

## Quick start (under 5 minutes)

**1. Install** (in a project that already uses Cypress; if yours doesn't, run `npm install --save-dev cypress` and `npx cypress open` first)

```sh
npm install --save-dev @quickinbox/cypress
```

**2. Get a free API key.** [Create a free QuickInbox account](https://quickinbox.net/business-signup?utm_source=github&utm_medium=plugin) (one minute, no credit card). In the Workspace, open **API Keys** and click **Create API key**. Keep **Namespace access** on **Any namespace**: such a key, made in your own account, can do everything this package does. (A namespace, such as `acme7x`, is the first part of your test addresses, as in `acme7x.smoke-test@quickinbox.net`. Your account got one when you signed up.) A key limited to some namespaces can read their email, but can't send email, read SMS or make 2FA codes. In a team someone else owns, SMS works only with the owner's key, and deleting email only with a key of the namespace's creator or of a team Owner or Admin.

**3. Put the key in an environment variable** of the shell that runs Cypress. Never commit it.

```sh
export QUICKINBOX_API_KEY=qk_live_...        # macOS and Linux
$env:QUICKINBOX_API_KEY = "qk_live_..."       # Windows PowerShell
```

It is read by Cypress's Node process, as it is: no `CYPRESS_` prefix, and no `cypress.env.json`.

**4. Add the plugin to `cypress.config.ts`** (or `.js`)

```ts
import { defineConfig } from 'cypress';
import { quickinboxPlugin } from '@quickinbox/cypress/plugin';

export default defineConfig({
  e2e: {
    setupNodeEvents(on, config) {
      return quickinboxPlugin(on, config);
    },
  },
});
```

Already have a `setupNodeEvents`? Call `quickinboxPlugin(on, config)` in it, after your own `on('task', ...)`, and return its result (the config, unchanged).

**5. Add the commands to your support file**, `cypress/support/e2e.ts` (or `.js`):

```ts
import '@quickinbox/cypress';
```

Now use `cy.quickinboxCreateInbox()` and `cy.quickinboxWaitForCode()` as above, and run your tests as usual:

```sh
npx cypress run
```

With TypeScript, the commands are typed as soon as the support file imports the package.

## A full example: sign up, get the email, enter the code

This repository has a small demo app with a signup form that emails a 6-digit code and a confirmation link: [`examples/signup-demo`](examples/signup-demo). Its test, complete:

```ts
// cypress/e2e/signup.cy.ts
describe('Acme signup', () => {
  it('signs up with the code from the email', () => {
    // inbox.address is a new, real address for this test only.
    cy.quickinboxCreateInbox().then((inbox) => {
      cy.visit('/');
      cy.get('#email').type(inbox.address);
      cy.get('#password').type('correct-horse-battery');
      cy.contains('button', 'Create account').click();
      cy.contains('h1', 'Check your email');

      // Waits for the email, then finds the one-time code in it.
      cy.quickinboxWaitForCode(inbox).then((code) => {
        cy.get('#code').type(code);
      });
      cy.contains('button', 'Verify').click();
      cy.contains('h1', 'Welcome to Acme');
    });
  });

  it('confirms the email with the link, and checks the email itself', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      cy.visit('/');
      cy.get('#email').type(inbox.address);
      cy.get('#password').type('correct-horse-battery');
      cy.contains('button', 'Create account').click();

      cy.quickinboxWaitForEmail(inbox, { subject: 'Confirm your Acme account' }).then((email) => {
        expect(email.text).to.contain('expires in 10 minutes');
        expect(email.html).to.contain('Confirm my email');
        // email.link is the confirmation link, not the "Unsubscribe" one.
        cy.visit(email.link!);
      });
      cy.contains('h1', 'Email confirmed');
    });
  });
});
```

To run it yourself, clone this repository, then:

```sh
npm install
QUICKINBOX_API_KEY=qk_live_... npm run demo
```

`npm run demo` starts the app on http://127.0.0.1:3456 and runs the test against it. The demo app sends its emails with the QuickInbox Send API, so it needs a key for the whole team (see step 2 above). Your own app sends through its own provider: the test doesn't change.

## Recipes

### Wait for a particular email

```ts
cy.quickinboxWaitForEmail(inbox, {
  subject: 'Reset your password', // contains, any case
  from: 'no-reply@your-app.example',
  body: /reset link/i,            // text or a regular expression
  timeout: 90_000,                // default: 60 seconds (the plugin's timeout)
});
```

Every filter you set must match. `cy.quickinboxWaitForCode()` and `cy.quickinboxWaitForLink()` take the same filters. A wait looks only at email that arrived after the inbox was made.

### Two emails in one test

Each wait gives the oldest matching email that no earlier wait on this inbox gave, so waits in a row take the emails in turn:

```ts
cy.quickinboxWaitForEmail(inbox, { subject: 'Welcome' });
cy.quickinboxWaitForCode(inbox); // the next email with a code, not the welcome email
```

After a "Resend code", wait for the first email before you ask for the second: the next wait then skips the first. Pass `includeSeen: true` to take an email again.

### Codes

```ts
cy.quickinboxWaitForCode(inbox);                          // 4 to 8 digits, also "123 456" and "123-456"
cy.quickinboxWaitForCode(inbox, { length: 6 });
cy.quickinboxWaitForCode(inbox, { alphanumeric: true });  // codes with letters, like K7QX9P
cy.quickinboxWaitForCode(inbox, { pattern: /PIN: (\d{4})/ }); // your own format: its first group is the code
```

The code is found by the words around it (code, verification, OTP, PIN, sign in... in about 30 languages), and dates, times, prices, phone numbers, years and order numbers are skipped.

### Links

```ts
cy.quickinboxWaitForLink(inbox).then((url) => cy.visit(url));       // the verification, sign-in, reset or invite link
cy.quickinboxWaitForLink(inbox, { match: 'reset-password' });        // the first link whose address or text has this
cy.quickinboxWaitForLink(inbox, { host: 'app.your-company.example' }); // the best link on this host
```

Unsubscribe, help and social links are skipped unless you pick them with `match`.

### The email itself

```ts
cy.quickinboxWaitForEmail(inbox).then((email) => {
  expect(email.subject).to.equal('Welcome to Acme');
  expect(email.from).to.equal('no-reply@acme.example'); // the address, without a display name
  expect(email.html).to.contain('Get started');
  expect(email.links.map((link) => link.url)).to.include('https://acme.example/start');
  cy.log(email.code ?? 'no code');           // the code in it, or null
  cy.log(email.link ?? 'no link');           // the verification link in it, or null
});
```

An email has `id`, `to`, `from`, `subject`, `receivedAt` (an ISO time), `text` (made from the HTML when there's no text part), `html`, `headers` (`{ key, value }`), `links` (`{ url, text }`, in order), `link`, `code`, `truncated` (true when QuickInbox kept only the start of a very long email), `attachments` and `spam` (QuickInbox's SPF, DKIM and content checks). `cy.quickinboxGetEmails(inbox)` gives the emails in the inbox now, oldest first, without waiting.

### More than one inbox in a test

```ts
cy.quickinboxCreateInbox({ label: 'owner' }).as('owner');
cy.quickinboxCreateInbox({ label: 'invitee' }).as('invitee');
cy.get('@invitee').quickinboxWaitForLink({ match: 'invitation' });
```

Every command that takes an inbox also chains off one. The `label` goes into the address (`acme7x.invitee-kqzmwpta@quickinbox.net`); without one, the test's title does.

### Check that no email was sent

```ts
cy.quickinboxExpectNoEmail(inbox, { subject: 'Welcome', timeout: 10_000 });
```

It watches the inbox for that long (default 5 seconds), and fails if a matching email arrives that no earlier wait gave. Without filters, any new email counts.

### SMS codes

```ts
it('logs in with the SMS code', () => {
  cy.quickinboxGetPhone().then((phone) => {
    cy.get('#phone').type(phone.number); // like +15551234567
    cy.contains('button', 'Send code').click();
    cy.quickinboxWaitForSmsCode(phone).then((code) => cy.get('#code').type(code));
  });
});
```

SMS testing needs a QuickInbox phone number: every paid plan includes one ([plans](https://quickinbox.net/business-pricing?utm_source=github&utm_medium=plugin)), which you claim once on the [SMS page](https://quickinbox.net/business-sms) of the Workspace. Each wait skips the messages that were on the number before `cy.quickinboxGetPhone()`. There are also `cy.quickinboxWaitForSms()` (the whole message: `from`, `body`, `code`, `link`), `cy.quickinboxWaitForSmsLink()` and `cy.quickinboxGetSmsMessages()`.

A number is shared by every test that uses it, so SMS tests must never run at the same time: two tests would read each other's codes. Cypress runs one spec at a time on a machine, so this matters when specs run on several machines at once (Cypress Cloud parallelization, or several CI jobs). Keep the SMS specs on one machine: for example, run them in a job of their own with `npx cypress run --spec "cypress/e2e/**/*.sms.cy.ts"`, and leave them out of the others with `--config excludeSpecPattern="**/*.sms.cy.ts"`.

To protect every account from floods, QuickInbox keeps only so many texts an hour from one sender, and only so many from senders new to the account; texts over those limits are not kept, so they never arrive. If a big SMS run hits this, trust your app's sender on the SMS page of the Workspace, and ask support@quickinbox.net if you need more texts an hour from one sender. Texts past the month's SMS allowance (your plan's texts and your SMS packages) are not kept either: see what is left on the SMS page, and add an SMS package or upgrade the plan, or email support@quickinbox.net for more.

With more than one number, choose one by its digits or id: `cy.quickinboxGetPhone('+15551234567')`, or `QUICKINBOX_PHONE_NUMBER`, or the `phoneNumber` option. Without a choice, your oldest active number is used.

### Two-factor sign-in (TOTP)

Give the secret your app shows when 2FA is turned on, and get the code an authenticator app would show now:

```ts
cy.quickinboxTotpCode('JBSWY3DPEHPK3PXP').then((code) => cy.get('#otp').type(code));
```

The code has at least 5 seconds left (`{ minSecondsLeft }` changes that); if the current one is about to change, it waits for the next. This needs an API key for the whole team, not one limited to some namespaces. The secret is sent to the QuickInbox API, which makes the code and doesn't save it: use the secrets of test accounts. A secret gives the usual 6-digit, 30-second codes (SHA1). For an app with other settings (8 digits, another period, SHA256 or SHA512), save its authenticator in QuickInbox once (`POST /api/business/authenticators` in the [API docs](https://quickinbox.net/business-api-docs)), and pass its id: `cy.quickinboxTotpCode({ id: 42 })`.

### The same address on every run

```ts
cy.quickinboxCreateInbox({ tag: 'smoke-test' }); // acme7x.smoke-test@quickinbox.net
```

Each wait only looks at email received after the inbox was made, so old email at that address is ignored. Every test, machine and CI job that uses the tag shares the address, so only one of them may use it at a time. Retries use it too: an email that a failed attempt's app sent late can reach the retry's wait. For tests with retries, use a `label` instead (a new address every time), or wait for something only this attempt's email has, such as `{ body: userName }`.

### An address your app already has

```ts
cy.quickinboxGetInbox('acme7x.qa-admin@quickinbox.net').then((inbox) => {
  cy.contains('button', 'Email me a sign-in link').click();
  cy.quickinboxWaitForLink(inbox).then((url) => cy.visit(url));
});
```

Like a new inbox, it skips the emails that were already there. Any address in your namespaces works, and so does a plain address string in place of the inbox in every command.

### Look further back

`since` takes a `Date`, a time in milliseconds such as `Date.now()`, or an email's `receivedAt` as it is:

```ts
cy.quickinboxGetEmails(inbox, { since: Date.now() - 3_600_000 }); // the last hour, also from before the inbox was made
```

### Send an email

```ts
cy.quickinboxSendEmail({ to: inbox.address, subject: 'Hello', text: 'Testing 1, 2, 3' });
```

It sends from `<namespace>.sender@quickinbox.net` (or `from`, an address in one of your namespaces) with the QuickInbox Send API. The free plan sends 100 emails a month, only to the quickinbox.net addresses of your namespaces that have no domain of their own.

### Your own domain

Add your domain to a namespace in the Workspace, then make addresses in that namespace with `QUICKINBOX_NAMESPACE` (or the `namespace` option). They look like `acme7x.sign-up-kqzmwpta@mail.your-company.example`.

### Clean up

```ts
cy.quickinboxDeleteEmails(inbox); // yields how many were deleted
```

The free plan keeps 500 emails for the whole account and removes the oldest when new ones arrive, so cleaning up is optional. Deleting needs a key made by the namespace's creator or by a team Owner or Admin.

## Commands

Every command that takes an inbox (or a phone) as its first argument also chains off one: `cy.get('@inbox').quickinboxWaitForCode()`.

| Command | Yields |
| --- | --- |
| `cy.quickinboxCreateInbox({ label?, tag? })` | A new inbox: `{ address, namespace, createdAt, id }`. |
| `cy.quickinboxGetInbox(address)` | An inbox for an address you chose. |
| `cy.quickinboxWaitForEmail(inbox, options?)` | The next matching email. |
| `cy.quickinboxWaitForCode(inbox, options?)` | The code in the next matching email that has one. |
| `cy.quickinboxWaitForLink(inbox, options?)` | The link in the next matching email that has one. |
| `cy.quickinboxGetEmails(inbox, { since? })` | The emails there now, oldest first. |
| `cy.quickinboxExpectNoEmail(inbox, options?)` | `null`; fails if a matching email arrives. |
| `cy.quickinboxDeleteEmails(inbox, { since? })` | How many emails were deleted. |
| `cy.quickinboxGetPhone(numberOrId?)` | Your phone number: `{ number, numberId, openedAt, id }`. |
| `cy.quickinboxWaitForSms(phone, options?)` | The next matching text message. |
| `cy.quickinboxWaitForSmsCode(phone, options?)` | The code in the next matching text that has one. |
| `cy.quickinboxWaitForSmsLink(phone, options?)` | The link in the next matching text that has one. |
| `cy.quickinboxGetSmsMessages(phone, { since? })` | The texts there now, oldest first. |
| `cy.quickinboxSendEmail({ to, subject, text?, html?, from? })` | `{ from, to, subject, queued }`. |
| `cy.quickinboxTotpCode(secretOrId, { minSecondsLeft? })` | The current 2FA code. |

Wait options: `subject`, `from`, `body` (text or a regular expression), `timeout`, `since`, `includeSeen`; for codes also `length`, `alphanumeric`, `pattern`; for links `match` and `host`. A `filter` function can't be used, as the wait runs in Node: yield the emails with `cy.quickinboxGetEmails()` and pick one in `.then()` instead.

## Configuration

| Environment variable | |
| --- | --- |
| `QUICKINBOX_API_KEY` | Your API key. Required. |
| `QUICKINBOX_NAMESPACE` | Which namespace to make addresses in, when your account has several. Default: your first active namespace on quickinbox.net, else your first active one. |
| `QUICKINBOX_PHONE_NUMBER` | Which phone number `cy.quickinboxGetPhone()` opens, when you have several. Default: your oldest active number. |
| `QUICKINBOX_BASE_URL` | The API address. Default `https://quickinbox.net`. |

Each of them is also an option of the plugin (`apiKey`, `namespace`, `phoneNumber`, `baseUrl`), with a few more:

```ts
setupNodeEvents(on, config) {
  return quickinboxPlugin(on, config, {
    timeout: 90_000,     // how long a wait may take when the command gives no timeout (default 60 000 ms)
    pollInterval: 1_000, // first pause between two checks (default 1 000 ms)
    namespace: 'acme7x', // instead of QUICKINBOX_NAMESPACE
  });
},
```

The others are `requestTimeout` (one API request, default 30 000 ms) and `fetch`. Cypress's own `defaultCommandTimeout` and `taskTimeout` don't limit the waits: a wait runs until it gets what it waits for or its own `timeout` ends.

In CI, store the key as a secret; for GitHub Actions:

```yaml
- uses: cypress-io/github-action@v6
  env:
    QUICKINBOX_API_KEY: ${{ secrets.QUICKINBOX_API_KEY }}
```

## When something goes wrong

A command that fails gives a `QuickInboxError` with a `code` and a message that says what to do. A wait that gets nothing lists every email that did arrive and why it didn't fit:

```
No email with a one-time code arrived at acme7x.sign-up-kqzmwpta@quickinbox.net within 60 s.
1 email arrived at this address since 10:42:07 UTC, when the inbox was made, but none fit:
  - 10:42:09 UTC "Welcome" from no-reply@acme.example: no one-time code found in it (...)
```

| `code` | When |
| --- | --- |
| `TIMEOUT` | No matching email or SMS in time. |
| `UNEXPECTED_EMAIL` | `cy.quickinboxExpectNoEmail()` saw an email arrive. |
| `MISSING_API_KEY`, `INVALID_API_KEY` | No key in the Cypress process's environment, or a wrong or revoked one. |
| `FORBIDDEN` | The key can't do this, or the plan doesn't allow it, such as a key limited to some namespaces asking for SMS. |
| `NO_NAMESPACE`, `NO_PHONE_NUMBER` | No namespace or phone number this package can use. A paid plan's number works once it is claimed on the SMS page. |
| `RATE_LIMITED` | Too many requests for too long, or a monthly allowance (like the free plan's 100 sends) is used up. The message says which limit it was and what to do. Need more? Email support@quickinbox.net. |
| `NETWORK_ERROR`, `SERVER_ERROR` | QuickInbox couldn't be reached, or had a problem. Reads are retried by themselves first; a send is never retried, so it can't go out twice. |
| `INVALID_ARGUMENT` | An option is not valid. The message says what was expected. |

To check for one in a test, catch the failure:

```ts
cy.on('fail', (error) => {
  expect((error as Error & { code?: string }).code).to.equal('TIMEOUT');
  return false;
});
```

Every email your tests received is also in the Mail Viewer of the [QuickInbox Workspace](https://quickinbox.net/business-workspace).

## How it works

`inbox.address` looks like `acme7x.signs-up-with-the-emailed-kqzmwpta@quickinbox.net`: your namespace, words from the test title, and a random part. QuickInbox receives email for every address in your namespace without any setup, so your app can send to it from anywhere.

The commands run as Cypress tasks in Cypress's Node process, where the plugin keeps the API key; the browser only gets the inbox's address and what the commands yield. The waits ask the QuickInbox API for new email at the address: about once a second at first, then every 3 seconds, until the email arrives or the time is up. A long wait answers the browser every 20 seconds that it is still running, so it never runs into Cypress's task timeout, and it stops by itself when the test that started it is gone.

API requests are limited per key and per IP address, over a sliding minute, and so is how fast an account sends email; in its first week, a new account may also send only so much in an hour. The client reads the request limit from each answer and slows its checks down before it is reached. When many CI machines run at the same time, give each its own key. Need more? Email support@quickinbox.net.

QuickInbox also guards every account against floods of email: it limits how much mail one sender may deliver in an hour and in a month, and how much may come from senders that are new to the account. Mail over a limit is held back: the sending server is asked to try again later, so the email arrives late. If a big test run hits this, trust your app's sender on the **Namespaces** page of the Workspace (that lifts its monthly limit), and ask support@quickinbox.net if you need more mail an hour.

The free plan receives 5,000 emails a month and sends 100. Past the month's allowance, QuickInbox refuses new mail until the allowance renews: see what is left on the **Usage** page of the Workspace, and upgrade the plan or email support@quickinbox.net for more. See [all plans](https://quickinbox.net/business-pricing?utm_source=github&utm_medium=plugin) and the [API documentation](https://quickinbox.net/business-api-docs).

This package is built on the client of [@quickinbox/playwright](https://github.com/quickinbox/quickinbox-playwright), bundled in, so both find codes and links the same way.

## Requirements

Node.js 20 or newer, and Cypress 13 or newer. Building this repository from source needs Node.js 22 or newer.

## Running this repository's tests

```sh
npm test                    # the plugin's tasks, against a stand-in for the API (no key needed)
npm run test:cypress        # the commands in a real Cypress, against the stand-in
npm run build && npm run test:package   # packs the package and checks it the way npm users install it
QUICKINBOX_API_KEY=qk_live_... npm run test:live   # the commands against the real API
QUICKINBOX_API_KEY=qk_live_... npm run demo        # the signup demo
```

The live tests and the demo need a key for the whole team, made by the team's owner or an Admin, or by the person who created the namespace (the live tests delete their email). They also need an active namespace with no domain of its own and a plain name: on the Free plan the Send API sends only to such namespaces, and it refuses namespaces whose name looks official, with words like "security", "login" or "billing". Each live run sends 2 emails, and `npm run demo` 2 more, out of the free plan's 100 a month.

## Support

Questions, ideas or problems: **support@quickinbox.net**.

## License

[MIT](LICENSE) © QuickInbox
