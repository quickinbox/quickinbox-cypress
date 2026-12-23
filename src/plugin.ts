/// <reference types="cypress" />
// The Node side: call quickinboxPlugin(on, config) in setupNodeEvents. It registers the tasks
// the commands run. The API key is read here, in Node, from QUICKINBOX_API_KEY (or the apiKey
// option): it never reaches the browser.

import { randomBytes } from 'node:crypto';
import { clearTimeout, setTimeout } from 'node:timers';
import {
  QuickInbox,
  isQuickInboxError,
  type Email,
  type Inbox,
  type Phone,
  type SmsMessage,
  type TotpSource,
} from '@quickinbox/playwright/client';
import { SLICE_MS, TASK, fromWire, type Envelope, type InboxHandle, type PhoneHandle, type WireError } from './wire.js';

export type { InboxHandle, PhoneHandle } from './wire.js';

/** Options for quickinboxPlugin(). All of them are optional. */
export interface QuickInboxPluginOptions {
  /** Your QuickInbox API key. Default: the QUICKINBOX_API_KEY environment variable. */
  apiKey?: string;
  /**
   * The namespace to make addresses in (the first part of the address). Default: the
   * QUICKINBOX_NAMESPACE environment variable, else your first active namespace.
   */
  namespace?: string;
  /**
   * The phone number ("+15551234567"), or its id, that cy.quickinboxGetPhone() opens when it is
   * given none. Default: the QUICKINBOX_PHONE_NUMBER environment variable, else your oldest
   * active number.
   */
  phoneNumber?: string | number;
  /** Default: the QUICKINBOX_BASE_URL environment variable, else https://quickinbox.net */
  baseUrl?: string;
  /** How long a wait may take when the command gives no timeout, in milliseconds. Default 60000. 0: no limit. */
  timeout?: number;
  /** First pause between two checks for new mail, in milliseconds. Default 1000. */
  pollInterval?: number;
  /** Time limit for one API request, in milliseconds. Default 30000. */
  requestTimeout?: number;
  /** A fetch function to use instead of the global one (for proxies or tests). */
  fetch?: typeof fetch;
}

/**
 * How long a task answers within (done, or still running), and how long a running task waits to
 * be asked for again before it is stopped (the test ended, or was stopped). Tests shorten them.
 * @internal
 */
export const _timing = { sliceMs: SLICE_MS, abandonedMs: 60_000 };
/** How many receivedAt times are remembered, so that `since: email.receivedAt` stays exact. */
const REMEMBERED_TIMES = 5_000;

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString('hex')}`;
}

function wireError(error: unknown): WireError {
  if (isQuickInboxError(error)) {
    return { name: 'QuickInboxError', message: error.message, code: error.code, ...(error.status !== undefined ? { status: error.status } : {}) };
  }
  if (error instanceof Error) return { name: error.name || 'Error', message: error.message };
  return { name: 'Error', message: String(error) };
}

function argsOf(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' ? (value as Record<string, unknown>) : {};
}

interface Running {
  done: Promise<Envelope<unknown>>;
  controller: AbortController;
  /** Stops the task when nobody asks for it any more. */
  abandoned?: NodeJS.Timeout;
}

/**
 * Registers the QuickInbox tasks. Call it in setupNodeEvents, and return its result (the
 * config, unchanged):
 *
 * ```ts
 * import { defineConfig } from 'cypress';
 * import { quickinboxPlugin } from '@quickinbox/cypress/plugin';
 *
 * export default defineConfig({
 *   e2e: {
 *     setupNodeEvents(on, config) {
 *       return quickinboxPlugin(on, config);
 *     },
 *   },
 * });
 * ```
 *
 * The key comes from QUICKINBOX_API_KEY in the environment Cypress runs in (or `apiKey`). The
 * client is made at the first command, so a missing key fails that command, with what to do.
 */
export function quickinboxPlugin(
  on: Cypress.PluginEvents,
  config: Cypress.PluginConfigOptions,
  options: QuickInboxPluginOptions = {},
): Cypress.PluginConfigOptions {
  if (typeof on !== 'function') {
    throw new TypeError('quickinboxPlugin(on, config) takes the `on` and `config` that setupNodeEvents(on, config) gets.');
  }
  if (options === null || typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError("quickinboxPlugin(on, config, options) takes its options as an object, such as { namespace: 'acme7x' }.");
  }
  const clientOptions = { ...options };
  let client: QuickInbox | undefined;
  const quickinbox = (): QuickInbox => (client ??= new QuickInbox(clientOptions));
  const inboxes = new Map<string, Inbox>();
  const byAddress = new Map<string, Inbox>();
  const phones = new Map<string, Phone>();
  const running = new Map<string, Running>();
  /** The receivedAt Dates of the emails and texts given to the browser, by their time. */
  const receivedDates = new Map<number, Date>();

  const remember = (date: Date): string => {
    receivedDates.delete(date.getTime());
    receivedDates.set(date.getTime(), date);
    if (receivedDates.size > REMEMBERED_TIMES) receivedDates.delete(receivedDates.keys().next().value as number);
    return date.toISOString();
  };

  const emailJSON = (email: Email): Record<string, unknown> => ({
    id: email.id,
    namespace: email.namespace,
    to: email.to,
    from: email.from,
    subject: email.subject,
    receivedAt: remember(email.receivedAt),
    text: email.text,
    html: email.html,
    headers: email.headers.map((header) => ({ key: header.key, value: header.value })),
    links: email.linkDetails.map((link) => ({ ...link })),
    link: email.link,
    code: email.code,
    truncated: email.truncated,
    attachments: email.attachments.map((attachment) => attachment.toJSON()),
    spam: email.spam,
  });

  const smsJSON = (sms: SmsMessage): Record<string, unknown> => ({
    id: sms.id,
    to: sms.to,
    from: sms.from,
    body: sms.body,
    receivedAt: remember(sms.receivedAt),
    links: [...sms.links],
    link: sms.link,
    code: sms.code,
  });

  /** The command's options for the client: regular expressions made again, and `since` read back. */
  const optionsOf = (args: unknown, signal: AbortSignal): Record<string, unknown> => {
    const out = fromWire(argsOf(args).options);
    const since = out.since;
    if (typeof since === 'string') {
      const ms = Date.parse(since);
      if (!Number.isFinite(ms)) throw new TypeError(`since: ${JSON.stringify(since)} is not a time. Pass a Date, a time in milliseconds, or an email's receivedAt.`);
      out.since = receivedDates.get(ms) ?? ms;
    } else if (typeof since === 'number') {
      out.since = receivedDates.get(since) ?? since;
    }
    out.signal = signal;
    return out;
  };

  const keep = (inbox: Inbox): InboxHandle => {
    const id = newId('inbox');
    inboxes.set(id, inbox);
    byAddress.set(inbox.address.toLowerCase(), inbox);
    return { id, address: inbox.address, namespace: inbox.namespace, createdAt: inbox.createdAt.toISOString() };
  };

  const inboxOf = async (ref: unknown): Promise<Inbox> => {
    if (typeof ref === 'string' && ref.includes('@')) {
      const address = ref.trim().toLowerCase();
      const known = byAddress.get(address);
      if (known) return known;
      const inbox = await quickinbox().inbox(ref.trim());
      byAddress.set(address, inbox);
      return inbox;
    }
    const handle = ref as Partial<InboxHandle> | null;
    if (handle && typeof handle.id === 'string') {
      const inbox = inboxes.get(handle.id);
      if (inbox) return inbox;
      // Cypress restarted its Node side (the config changed in `cypress open`): open the address again.
      if (typeof handle.address === 'string') return inboxOf(handle.address);
    }
    throw new TypeError('Pass the inbox that cy.quickinboxCreateInbox() yielded, or an email address.');
  };

  const phoneOf = (ref: unknown): Phone => {
    const handle = ref as Partial<PhoneHandle> | null;
    const phone = handle && typeof handle.id === 'string' ? phones.get(handle.id) : undefined;
    if (phone) return phone;
    throw new TypeError(
      handle && typeof handle.id === 'string'
        ? 'This phone was opened before Cypress restarted its Node side: open it again with cy.quickinboxGetPhone().'
        : 'Pass the phone that cy.quickinboxGetPhone() yielded.',
    );
  };

  /** Answers with the task's result, or with `{ pending }` when it isn't done within `_timing.sliceMs`. */
  const answer = async (id: string): Promise<Envelope<unknown>> => {
    const task = running.get(id);
    if (!task) {
      return {
        ok: false,
        error: { name: 'QuickInboxError', message: 'This QuickInbox wait is no longer running: Cypress restarted its Node side (the config changed?). Run the test again.' },
      };
    }
    if (task.abandoned) clearTimeout(task.abandoned);
    let timer: NodeJS.Timeout | undefined;
    const slice = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => resolve(undefined), _timing.sliceMs);
    });
    const result = await Promise.race([task.done, slice]);
    clearTimeout(timer);
    if (result !== undefined) {
      running.delete(id);
      return result;
    }
    task.abandoned = setTimeout(() => {
      running.delete(id);
      task.controller.abort();
    }, _timing.abandonedMs);
    task.abandoned.unref();
    return { pending: id };
  };

  /** Starts a task's work, and answers as answer() does. */
  const start = (work: (signal: AbortSignal) => Promise<unknown>): Promise<Envelope<unknown>> => {
    const id = newId('task');
    const controller = new AbortController();
    const done = (async (): Promise<Envelope<unknown>> => {
      try {
        const value = await work(controller.signal);
        return { ok: true, value: value === undefined ? null : value };
      } catch (error) {
        return { ok: false, error: wireError(error) };
      }
    })();
    running.set(id, { done, controller });
    return answer(id);
  };

  on('task', {
    [`${TASK}poll`]: (args: unknown) => answer(String(argsOf(args).id)),
    [`${TASK}createInbox`]: (args: unknown) =>
      start(async () => {
        const { label, tag } = fromWire(argsOf(args).options);
        return keep(await quickinbox().createInbox({ label, tag } as { label?: string; tag?: string }));
      }),
    [`${TASK}inbox`]: (args: unknown) =>
      start(async () => {
        const address = argsOf(args).address;
        if (typeof address !== 'string') throw new TypeError("cy.quickinboxGetInbox() takes an email address, such as 'acme7x.smoke@quickinbox.net'.");
        return keep(await quickinbox().inbox(address));
      }),
    [`${TASK}waitForEmail`]: (args: unknown) =>
      start(async (signal) => emailJSON(await (await inboxOf(argsOf(args).inbox)).waitForEmail(optionsOf(args, signal)))),
    [`${TASK}waitForCode`]: (args: unknown) => start(async (signal) => (await inboxOf(argsOf(args).inbox)).waitForCode(optionsOf(args, signal))),
    [`${TASK}waitForLink`]: (args: unknown) => start(async (signal) => (await inboxOf(argsOf(args).inbox)).waitForLink(optionsOf(args, signal))),
    [`${TASK}getEmails`]: (args: unknown) =>
      start(async (signal) => (await (await inboxOf(argsOf(args).inbox)).getEmails(optionsOf(args, signal))).map(emailJSON)),
    [`${TASK}expectNoEmail`]: (args: unknown) =>
      start(async (signal) => {
        await (await inboxOf(argsOf(args).inbox)).expectNoEmail(optionsOf(args, signal));
        return null;
      }),
    [`${TASK}deleteEmails`]: (args: unknown) => start(async (signal) => (await inboxOf(argsOf(args).inbox)).deleteEmails(optionsOf(args, signal))),
    [`${TASK}getPhone`]: (args: unknown) =>
      start(async () => {
        const which = argsOf(args).number;
        const phone = await quickinbox().sms.getPhone(typeof which === 'string' || typeof which === 'number' ? which : undefined);
        const id = newId('phone');
        phones.set(id, phone);
        return { id, number: phone.number, numberId: phone.id, openedAt: new Date().toISOString() } satisfies PhoneHandle;
      }),
    [`${TASK}waitForSms`]: (args: unknown) => start(async (signal) => smsJSON(await phoneOf(argsOf(args).phone).waitForSms(optionsOf(args, signal)))),
    [`${TASK}waitForSmsCode`]: (args: unknown) => start(async (signal) => phoneOf(argsOf(args).phone).waitForCode(optionsOf(args, signal))),
    [`${TASK}waitForSmsLink`]: (args: unknown) => start(async (signal) => phoneOf(argsOf(args).phone).waitForLink(optionsOf(args, signal))),
    [`${TASK}getSmsMessages`]: (args: unknown) =>
      start(async (signal) => (await phoneOf(argsOf(args).phone).getMessages(optionsOf(args, signal))).map(smsJSON)),
    [`${TASK}sendEmail`]: (args: unknown) =>
      start(async (signal) => quickinbox().sendEmail({ ...fromWire(argsOf(args).options), signal } as unknown as Parameters<QuickInbox['sendEmail']>[0])),
    [`${TASK}totp`]: (args: unknown) =>
      start(async (signal) => {
        const { minSecondsLeft } = fromWire(argsOf(args).options);
        const code = await quickinbox().getTotpCode(argsOf(args).source as TotpSource, {
          ...(minSecondsLeft === undefined ? {} : { minSecondsLeft: minSecondsLeft as number }),
          signal,
        });
        return { code: code.code, expiresAt: code.expiresAt.toISOString() };
      }),
  });
  return config;
}
