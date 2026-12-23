// What crosses between the browser (the commands) and Node (the plugin's tasks). cy.task sends
// plain JSON, so a regular expression or a date is sent as a plain value and made again on
// the other side.

/** The prefix of every task this package registers. */
export const TASK = 'quickinbox:';

/** A regular expression, as it crosses to Node. */
export interface WireRegExp {
  $regexp: string;
  flags: string;
}

/** An error, as it crosses back to the browser. */
export interface WireError {
  name: string;
  message: string;
  code?: string;
  status?: number;
}

/**
 * What every task answers. Tasks never throw, so the command can fail with QuickInbox's own
 * message. A task that isn't done within a short time answers `{ pending }`, and the command asks
 * again with the `poll` task: so no wait, however long, runs into cy.task's own time limit.
 */
export type Envelope<T> = { ok: true; value: T } | { ok: false; error: WireError } | { pending: string };

/** How long a task answers within, at most, before it says it is still running. */
export const SLICE_MS = 20_000;

/** Option names whose values may be a regular expression. */
const MATCHERS = new Set(['subject', 'from', 'body', 'match', 'pattern']);

/** Options as they cross to Node: regular expressions as WireRegExp, dates as milliseconds. */
export function toWire(options: Record<string, unknown> | undefined, command: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (options === undefined || options === null) return out;
  if (typeof options !== 'object' || Array.isArray(options)) {
    throw new TypeError(`${command} takes its options as an object, such as { subject: 'Welcome' }.`);
  }
  for (const [key, value] of Object.entries(options)) {
    if (value === undefined) continue;
    if (typeof value === 'function') {
      throw new TypeError(
        `${command}: "${key}" can't be a function, as the wait runs in Node, not in the browser. ` +
          'Match with subject, from or body (text or a regular expression), or get the emails and pick one in .then().',
      );
    }
    if (value instanceof RegExp && MATCHERS.has(key)) out[key] = { $regexp: value.source, flags: value.flags } satisfies WireRegExp;
    else if (value instanceof Date) out[key] = value.getTime();
    else out[key] = value;
  }
  return out;
}

/** Options as Node reads them: what toWire() sent, made back into regular expressions. */
export function fromWire(options: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (options === null || typeof options !== 'object') return out;
  for (const [key, value] of Object.entries(options as Record<string, unknown>)) {
    if (value !== null && typeof value === 'object' && typeof (value as WireRegExp).$regexp === 'string') {
      const re = value as WireRegExp;
      out[key] = new RegExp(re.$regexp, typeof re.flags === 'string' ? re.flags : '');
    } else out[key] = value;
  }
  return out;
}

/** An inbox, as the commands yield it. */
export interface InboxHandle {
  /** This run's id for the inbox; the commands find it by this id. */
  id: string;
  /** The inbox's email address, such as acme7x.sign-up-works-kqzmwpta@quickinbox.net. */
  address: string;
  /** Its namespace. */
  namespace: string;
  /** When it was made (ISO 8601). Its waits skip emails that came before. */
  createdAt: string;
}

/** A phone number, as cy.quickinboxGetPhone() yields it. */
export interface PhoneHandle {
  /** This run's id for the phone. */
  id: string;
  /** The number, such as +15551234567. */
  number: string;
  /** QuickInbox's id for the number. */
  numberId: number;
  /** When it was opened (ISO 8601). Its waits skip texts that came before. */
  openedAt: string;
}
