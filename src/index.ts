/// <reference types="cypress" />
// The browser side: `import '@quickinbox/cypress'` in your support file (cypress/support/e2e.ts)
// adds the cy.quickinbox* commands. Each one runs a task of the plugin, in Node, where the API
// key is: nothing here talks to QuickInbox directly.

import { SLICE_MS, TASK, toWire, type Envelope, type InboxHandle, type PhoneHandle, type WireError } from './wire.js';

export type { InboxHandle, PhoneHandle } from './wire.js';

/** Text to find (any case), or a regular expression to match. */
export type TextMatcher = string | RegExp;

/** A time: a Date, milliseconds since 1970 (such as Date.now()), or an ISO time such as an email's `receivedAt`. */
export type Since = Date | number | string;

/** Choices for a new inbox. */
export interface CreateInboxOptions {
  /** Words to show in the address. Default: the test's title. A random part is always added. */
  label?: string;
  /**
   * The exact part after `<namespace>.`, with no random part: the same tag gives the same
   * address every run. Waits skip the emails that were already there when the inbox was made.
   */
  tag?: string;
}

/** Filters for a wait. Every filter that is set must match. */
export interface WaitForEmailOptions {
  /** The subject contains this text (any case) or matches this regular expression. */
  subject?: TextMatcher;
  /** The sender's address contains this text (any case) or matches this regular expression. */
  from?: TextMatcher;
  /** The text or HTML body contains this text (any case) or matches this regular expression. */
  body?: TextMatcher;
  /** How long to wait, in milliseconds. Default: the plugin's timeout (60 seconds). 0: no limit. */
  timeout?: number;
  /**
   * Only emails that came at or after this time: a Date, a time in milliseconds such as
   * Date.now(), or an email's `receivedAt`. Default: when the inbox was made.
   */
  since?: Since;
  /** Also take an email an earlier wait on this inbox already returned. Default false. */
  includeSeen?: boolean;
}

/** How to find a code. */
export interface CodeOptions {
  /** Its length, or a range, such as 6 or { min: 4, max: 8 }. Default: 4 to 8. */
  length?: number | { min?: number; max?: number };
  /** A regular expression for the code; its first group, if it has one, is the code. */
  pattern?: RegExp;
  /** Codes with letters too, such as K7QX9P. Default false: digits only. */
  alphanumeric?: boolean;
}

/** Which link to take. */
export interface LinkOptions {
  /** The link's address or its text contains this text (any case), or matches this regular expression. */
  match?: TextMatcher;
  /** The link is on this host or one under it, such as 'app.example'. */
  host?: string;
}

/** Filters and time for cy.quickinboxExpectNoEmail(). Every filter that is set must match for an email to count. */
export interface ExpectNoEmailOptions {
  subject?: TextMatcher;
  from?: TextMatcher;
  body?: TextMatcher;
  /** How long to watch, in milliseconds. Default 5000. */
  timeout?: number;
  /** Only count emails that came at or after this time. Default: when the inbox was made. */
  since?: Since;
}

/** Filters for a wait on a text message. */
export interface WaitForSmsOptions {
  /** The sender contains this text (any case) or matches this regular expression. */
  from?: TextMatcher;
  /** The message contains this text (any case) or matches this regular expression. */
  body?: TextMatcher;
  /** How long to wait, in milliseconds. Default: the plugin's timeout (60 seconds). 0: no limit. */
  timeout?: number;
  /**
   * Only texts that came at or after this time: a Date, a time in milliseconds such as
   * Date.now(), or a text's `receivedAt`. Default: when the phone was opened.
   */
  since?: Since;
  /** Also take a text an earlier wait on this phone already returned. Default false. */
  includeSeen?: boolean;
}

export interface SendEmailOptions {
  to: string;
  subject: string;
  text?: string;
  html?: string;
  /** An address in one of your namespaces. Default: `<namespace>.sender@<its domain>`. */
  from?: string;
}

/** What cy.quickinboxSendEmail() yields. */
export interface SendEmailResult {
  from: string;
  to: string;
  subject: string;
  /** True when QuickInbox took the email to send a moment later. */
  queued: boolean;
}

/** A link in an email. */
export interface QuickInboxLink {
  url: string;
  /** What the link says on screen: its text, or its image's alt text. */
  text: string;
  /** True when the link shows only an image. */
  image?: boolean;
}

/** An email, as the commands yield it. */
export interface QuickInboxEmail {
  id: string;
  namespace: string;
  to: string;
  /** The sender's address, without a display name. */
  from: string;
  subject: string;
  /** When QuickInbox received it (ISO 8601). */
  receivedAt: string;
  /** The text part, or text made from the HTML when there is none. */
  text: string;
  /** The HTML part, or '' when there is none. */
  html: string;
  /** Its headers, in order: `key` is the header's name. */
  headers: { key: string; value: string }[];
  /** Its links, in order, each once. */
  links: QuickInboxLink[];
  /** The verification, sign-in, reset or invite link in it, or null. */
  link: string | null;
  /** The one-time code in it, or null. */
  code: string | null;
  /** True when QuickInbox kept only the start of a very long email. */
  truncated: boolean;
  attachments: { id: string; filename: string; contentType: string; size: number; inline: boolean; contentId: string | null }[];
  /** QuickInbox's spam report for the email (SPF, DKIM, content checks), as the API gives it. */
  spam: unknown;
}

/** A text message, as the commands yield it. */
export interface QuickInboxSms {
  id: string;
  to: string;
  from: string;
  body: string;
  /** When QuickInbox received it (ISO 8601). */
  receivedAt: string;
  /** The http(s) links in it, in order. */
  links: string[];
  /** The verification or sign-in link in it, or null. */
  link: string | null;
  /** The one-time code in it, or null. */
  code: string | null;
}

/** An inbox, or its email address. */
export type InboxRef = InboxHandle | string;

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable<Subject = any> {
      /** Makes a new inbox with a new address, for this test. Yields the inbox; its `address` goes in your form. */
      quickinboxCreateInbox(options?: CreateInboxOptions): Chainable<InboxHandle>;
      /** An inbox for an address you chose, such as one your app keeps. Waits skip the emails already there. */
      quickinboxGetInbox(address: string): Chainable<InboxHandle>;
      /** Waits for an email in the inbox, and yields it. */
      quickinboxWaitForEmail(inbox: InboxRef, options?: WaitForEmailOptions): Chainable<QuickInboxEmail>;
      /** Waits for an email in the inbox this chain yields. */
      quickinboxWaitForEmail(options?: WaitForEmailOptions): Chainable<QuickInboxEmail>;
      /** Waits for an email with a one-time code, and yields the code. */
      quickinboxWaitForCode(inbox: InboxRef, options?: WaitForEmailOptions & CodeOptions): Chainable<string>;
      /** Waits for an email with a one-time code in the inbox this chain yields. */
      quickinboxWaitForCode(options?: WaitForEmailOptions & CodeOptions): Chainable<string>;
      /** Waits for an email with a link (such as "Confirm your email"), and yields its URL. */
      quickinboxWaitForLink(inbox: InboxRef, options?: WaitForEmailOptions & LinkOptions): Chainable<string>;
      /** Waits for an email with a link in the inbox this chain yields. */
      quickinboxWaitForLink(options?: WaitForEmailOptions & LinkOptions): Chainable<string>;
      /** Yields the emails in the inbox now, oldest first, without waiting. */
      quickinboxGetEmails(inbox: InboxRef, options?: { since?: Since }): Chainable<QuickInboxEmail[]>;
      /** Yields the emails in the inbox this chain yields. */
      quickinboxGetEmails(options?: { since?: Since }): Chainable<QuickInboxEmail[]>;
      /** Fails if an email (that matches the filters) reaches the inbox within the timeout. */
      quickinboxExpectNoEmail(inbox: InboxRef, options?: ExpectNoEmailOptions): Chainable<null>;
      /** Fails if an email reaches the inbox this chain yields within the timeout. */
      quickinboxExpectNoEmail(options?: ExpectNoEmailOptions): Chainable<null>;
      /** Deletes the inbox's emails, and yields how many went. */
      quickinboxDeleteEmails(inbox: InboxRef, options?: { since?: Since }): Chainable<number>;
      /** Deletes the emails of the inbox this chain yields. */
      quickinboxDeleteEmails(options?: { since?: Since }): Chainable<number>;
      /** Opens your QuickInbox phone number (or the one with these digits or this id). Its waits skip the texts already there. */
      quickinboxGetPhone(numberOrId?: string | number): Chainable<PhoneHandle>;
      /** Waits for a text message, and yields it. */
      quickinboxWaitForSms(phone: PhoneHandle, options?: WaitForSmsOptions): Chainable<QuickInboxSms>;
      /** Waits for a text message on the phone this chain yields. */
      quickinboxWaitForSms(options?: WaitForSmsOptions): Chainable<QuickInboxSms>;
      /** Waits for a text message with a one-time code, and yields the code. */
      quickinboxWaitForSmsCode(phone: PhoneHandle, options?: WaitForSmsOptions & CodeOptions): Chainable<string>;
      /** Waits for a text message with a code on the phone this chain yields. */
      quickinboxWaitForSmsCode(options?: WaitForSmsOptions & CodeOptions): Chainable<string>;
      /** Waits for a text message with a link, and yields its URL. */
      quickinboxWaitForSmsLink(phone: PhoneHandle, options?: WaitForSmsOptions & LinkOptions): Chainable<string>;
      /** Waits for a text message with a link on the phone this chain yields. */
      quickinboxWaitForSmsLink(options?: WaitForSmsOptions & LinkOptions): Chainable<string>;
      /** Yields the phone's text messages now, oldest first. */
      quickinboxGetSmsMessages(phone: PhoneHandle, options?: { since?: Since }): Chainable<QuickInboxSms[]>;
      /** Yields the text messages of the phone this chain yields. */
      quickinboxGetSmsMessages(options?: { since?: Since }): Chainable<QuickInboxSms[]>;
      /** Sends an email with the QuickInbox Send API, and yields what was sent. */
      quickinboxSendEmail(options: SendEmailOptions): Chainable<SendEmailResult>;
      /**
       * Yields the current two-factor (TOTP) code for a Base32 secret, or for an authenticator
       * saved in QuickInbox ({ id }). With `minSecondsLeft`, waits for the next code when this one
       * ends sooner.
       */
      quickinboxTotpCode(source: string | { secret: string } | { id: number | string }, options?: { minSecondsLeft?: number }): Chainable<string>;
    }
  }
}

/** cy.task's time limit: a task answers within SLICE_MS (done, or still running), and this leaves room for a slow machine. */
const TASK_TIMEOUT_MS = SLICE_MS + 40_000;

class QuickInboxError extends Error {
  code?: string;
  status?: number;
  constructor(error: WireError) {
    super(error.message);
    this.name = error.name === 'TypeError' ? 'TypeError' : 'QuickInboxError';
    if (error.code !== undefined) this.code = error.code;
    if (error.status !== undefined) this.status = error.status;
  }
}

function isInboxHandle(value: unknown): value is InboxHandle {
  return value !== null && typeof value === 'object' && typeof (value as InboxHandle).id === 'string' && typeof (value as InboxHandle).address === 'string';
}

function isPhoneHandle(value: unknown): value is PhoneHandle {
  return value !== null && typeof value === 'object' && typeof (value as PhoneHandle).id === 'string' && typeof (value as PhoneHandle).number === 'string';
}

/** The target and the options of a command that may be chained off an inbox or a phone. */
function targetAndOptions(subject: unknown, args: unknown[]): [unknown, unknown] {
  return subject === undefined ? [args[0], args[1]] : [subject, args[0]];
}

function inboxRef(command: string, value: unknown): InboxRef {
  if (isInboxHandle(value)) return { id: value.id, address: value.address, namespace: value.namespace, createdAt: value.createdAt };
  if (typeof value === 'string' && value.includes('@')) return value.trim();
  throw new TypeError(
    `cy.${command}() needs an inbox: the one cy.quickinboxCreateInbox() yielded, or its address. ` +
      "For example: cy.quickinboxCreateInbox().then((inbox) => { ...; cy.quickinboxWaitForCode(inbox) }).",
  );
}

function phoneRef(command: string, value: unknown): PhoneHandle {
  if (isPhoneHandle(value)) return value;
  throw new TypeError(
    `cy.${command}() needs a phone: the one cy.quickinboxGetPhone() yielded. ` +
      'For example: cy.quickinboxGetPhone().then((phone) => { ...; cy.quickinboxWaitForSmsCode(phone) }).',
  );
}

/** Runs one of the plugin's tasks, logs it, and yields its value or fails with QuickInbox's message. */
function run<T>(command: string, task: string, args: Record<string, unknown>, message: string): Cypress.Chainable<T> {
  const log = Cypress.log({
    name: command,
    message,
    autoEnd: false,
    consoleProps: () => ({ Command: `cy.${command}()`, ...args }),
  });
  const fail = (error: Error): never => {
    log.error(error);
    throw error;
  };
  const settle = (envelope: Envelope<T> | null): T | Cypress.Chainable<T> => {
    if (envelope !== null && typeof envelope === 'object' && typeof (envelope as { pending?: unknown }).pending === 'string') {
      // Still running in Node: ask again (each ask answers within SLICE_MS).
      const id = (envelope as { pending: string }).pending;
      return cy.task<Envelope<T>>(`${TASK}poll`, { id }, { log: false, timeout: TASK_TIMEOUT_MS }).then(settle) as unknown as Cypress.Chainable<T>;
    }
    if (envelope === null || typeof envelope !== 'object' || !('ok' in envelope)) {
      return fail(
        new Error(
          `cy.${command}(): the task ${TASK}${task} gave an answer QuickInbox's plugin never gives. Is another plugin using the same task name? ` +
            'Call quickinboxPlugin(on, config) last in setupNodeEvents.',
        ),
      );
    }
    if (!envelope.ok) return fail(new QuickInboxError(envelope.error));
    log.set({ consoleProps: () => ({ Command: `cy.${command}()`, ...args, Yielded: envelope.value }) });
    log.end();
    return envelope.value;
  };
  return cy.task<Envelope<T>>(`${TASK}${task}`, args, { log: false, timeout: TASK_TIMEOUT_MS }).then(settle) as unknown as Cypress.Chainable<T>;
}

function addressOf(ref: InboxRef): string {
  return typeof ref === 'string' ? ref : ref.address;
}

/** Commands that wait on an inbox, or read it. */
const INBOX_COMMANDS: [command: string, task: string, verb: string][] = [
  ['quickinboxWaitForEmail', 'waitForEmail', 'wait for an email to'],
  ['quickinboxWaitForCode', 'waitForCode', 'wait for a code at'],
  ['quickinboxWaitForLink', 'waitForLink', 'wait for a link at'],
  ['quickinboxGetEmails', 'getEmails', 'emails of'],
  ['quickinboxExpectNoEmail', 'expectNoEmail', 'no email to'],
  ['quickinboxDeleteEmails', 'deleteEmails', 'delete the emails of'],
];

for (const [command, task, verb] of INBOX_COMMANDS) {
  Cypress.Commands.add(command as keyof Cypress.Chainable, { prevSubject: 'optional' }, (subject: unknown, ...args: unknown[]) => {
    const [target, rawOptions] = targetAndOptions(subject, args);
    const inbox = inboxRef(command, target);
    const options = toWire(rawOptions as Record<string, unknown> | undefined, `cy.${command}()`);
    return run(command, task, { inbox, options }, `${verb} ${addressOf(inbox)}`);
  });
}

/** Commands that wait on a phone, or read it. */
const PHONE_COMMANDS: [command: string, task: string, verb: string][] = [
  ['quickinboxWaitForSms', 'waitForSms', 'wait for a text to'],
  ['quickinboxWaitForSmsCode', 'waitForSmsCode', 'wait for a code at'],
  ['quickinboxWaitForSmsLink', 'waitForSmsLink', 'wait for a link at'],
  ['quickinboxGetSmsMessages', 'getSmsMessages', 'texts of'],
];

for (const [command, task, verb] of PHONE_COMMANDS) {
  Cypress.Commands.add(command as keyof Cypress.Chainable, { prevSubject: 'optional' }, (subject: unknown, ...args: unknown[]) => {
    const [target, rawOptions] = targetAndOptions(subject, args);
    const phone = phoneRef(command, target);
    const options = toWire(rawOptions as Record<string, unknown> | undefined, `cy.${command}()`);
    return run(command, task, { phone, options }, `${verb} ${phone.number}`);
  });
}

Cypress.Commands.add('quickinboxCreateInbox', (options?: CreateInboxOptions) => {
  const wire = toWire(options as Record<string, unknown> | undefined, 'cy.quickinboxCreateInbox()');
  if (wire.label === undefined && wire.tag === undefined && Cypress.currentTest?.title) wire.label = Cypress.currentTest.title;
  return run<InboxHandle>('quickinboxCreateInbox', 'createInbox', { options: wire }, wire.tag !== undefined ? `tag ${String(wire.tag)}` : 'new inbox');
});

Cypress.Commands.add('quickinboxGetInbox', (address: string) => {
  if (typeof address !== 'string' || !address.includes('@')) {
    throw new TypeError("cy.quickinboxGetInbox() takes an email address, such as 'acme7x.smoke-test@quickinbox.net'.");
  }
  return run<InboxHandle>('quickinboxGetInbox', 'inbox', { address: address.trim() }, address.trim());
});

Cypress.Commands.add('quickinboxGetPhone', (numberOrId?: string | number) => {
  if (numberOrId !== undefined && typeof numberOrId !== 'string' && typeof numberOrId !== 'number') {
    throw new TypeError("cy.quickinboxGetPhone() takes a number's digits, such as '+15551234567', or its id, or nothing for your only number.");
  }
  return run<PhoneHandle>('quickinboxGetPhone', 'getPhone', numberOrId === undefined ? {} : { number: numberOrId }, numberOrId === undefined ? 'your number' : String(numberOrId));
});

Cypress.Commands.add('quickinboxSendEmail', (options: SendEmailOptions) => {
  const wire = toWire(options as unknown as Record<string, unknown>, 'cy.quickinboxSendEmail()');
  return run<SendEmailResult>('quickinboxSendEmail', 'sendEmail', { options: wire }, `to ${String(wire.to)}`);
});

Cypress.Commands.add('quickinboxTotpCode', (source: string | { secret: string } | { id: number | string }, options?: { minSecondsLeft?: number }) => {
  const wire = toWire(options as Record<string, unknown> | undefined, 'cy.quickinboxTotpCode()');
  const shown = typeof source === 'object' && source !== null && 'id' in source ? `authenticator ${String(source.id)}` : 'secret';
  return run<{ code: string; expiresAt: string }>('quickinboxTotpCode', 'totp', { source, options: wire }, shown).then((totp) => totp.code);
});
