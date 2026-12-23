import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { _timing, quickinboxPlugin, type InboxHandle, type PhoneHandle, type QuickInboxPluginOptions } from '../src/plugin.js';
import { SLICE_MS, toWire, type Envelope } from '../src/wire.js';
import { MockQuickInbox, TEST_KEY, totp } from './support/mock-server.js';

type Task = (args?: unknown) => Promise<Envelope<unknown>>;

let mock: MockQuickInbox;

beforeEach(async () => {
  mock = new MockQuickInbox();
  await mock.start();
  _timing.sliceMs = SLICE_MS;
  _timing.abandonedMs = 60_000;
});

afterEach(async () => {
  await mock.stop();
});

/** The plugin's tasks, as Cypress would get them from setupNodeEvents. */
function plugin(options: QuickInboxPluginOptions = {}): Record<string, Task> {
  const tasks: Record<string, Task> = {};
  const on = ((event: string, handlers: Record<string, Task>) => {
    expect(event).toBe('task');
    Object.assign(tasks, handlers);
  }) as unknown as Cypress.PluginEvents;
  const config = { projectRoot: '/tmp' } as Cypress.PluginConfigOptions;
  expect(quickinboxPlugin(on, config, { apiKey: TEST_KEY, baseUrl: mock.url, namespace: 'acme7x', pollInterval: 200, timeout: 5000, ...options })).toBe(config);
  return tasks;
}

/** Runs a task the way the commands do: asks again while it is still running. */
async function run<T>(tasks: Record<string, Task>, name: string, args: unknown = {}): Promise<Envelope<T>> {
  let answer = await tasks[`quickinbox:${name}`]!(args);
  while ('pending' in answer) answer = await tasks['quickinbox:poll']!({ id: answer.pending });
  return answer as Envelope<T>;
}

async function value<T>(tasks: Record<string, Task>, name: string, args: unknown = {}): Promise<T> {
  const answer = await run<T>(tasks, name, args);
  if (!('ok' in answer) || !answer.ok) throw new Error(`task ${name} failed: ${JSON.stringify(answer)}`);
  return answer.value;
}

async function failure(tasks: Record<string, Task>, name: string, args: unknown = {}): Promise<{ name: string; message: string; code?: string }> {
  const answer = await run(tasks, name, args);
  if (!('ok' in answer) || answer.ok) throw new Error(`task ${name} did not fail: ${JSON.stringify(answer)}`);
  return answer.error;
}

const wire = (options: Record<string, unknown>): Record<string, unknown> => toWire(options, 'test');

describe('setting up', () => {
  test('registers every task under quickinbox:, and gives the config back unchanged', () => {
    const tasks = plugin();
    expect(Object.keys(tasks).sort()).toEqual(
      [
        'createInbox', 'deleteEmails', 'expectNoEmail', 'getEmails', 'getPhone', 'getSmsMessages', 'inbox', 'poll', 'sendEmail', 'totp',
        'waitForCode', 'waitForEmail', 'waitForLink', 'waitForSms', 'waitForSmsCode', 'waitForSmsLink',
      ].map((name) => `quickinbox:${name}`).sort(),
    );
  });

  test('refuses an `on` that is not a function, and options that are not an object', () => {
    expect(() => quickinboxPlugin(undefined as never, {} as Cypress.PluginConfigOptions)).toThrow(/takes the `on` and `config`/);
    expect(() => quickinboxPlugin((() => {}) as never, {} as Cypress.PluginConfigOptions, 'acme7x' as never)).toThrow(/options as an object/);
  });

  test('without an API key, the first command fails with what to do, and setting up does not', async () => {
    const saved = process.env.QUICKINBOX_API_KEY;
    delete process.env.QUICKINBOX_API_KEY;
    try {
      const tasks = plugin({ apiKey: undefined });
      const error = await failure(tasks, 'createInbox', { options: {} });
      expect(error.message).toMatch(/QUICKINBOX_API_KEY/);
    } finally {
      if (saved !== undefined) process.env.QUICKINBOX_API_KEY = saved;
    }
  });
});

describe('inboxes', () => {
  test('createInbox gives a handle with a new address in the namespace, with the label in it', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: { label: 'Sign up works' } });
    expect(inbox.id).toMatch(/^inbox_[0-9a-f]{16}$/);
    expect(inbox.address).toMatch(/^acme7x\.sign-up-works-[a-z0-9]+@quickinbox\.net$/);
    expect(inbox.namespace).toBe('acme7x');
    expect(Number.isFinite(Date.parse(inbox.createdAt))).toBe(true);
  });

  test('a tag gives the same address every time', async () => {
    const tasks = plugin();
    const a = await value<InboxHandle>(tasks, 'createInbox', { options: { tag: 'smoke' } });
    const b = await value<InboxHandle>(tasks, 'createInbox', { options: { tag: 'smoke' } });
    expect(a.address).toBe('acme7x.smoke@quickinbox.net');
    expect(b.address).toBe(a.address);
    expect(b.id).not.toBe(a.id);
  });

  test('waitForCode gives the code of an email that comes later', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receiveLater(400, inbox.address, { subject: 'Your code', text: 'Your verification code is 482913. It expires in 10 minutes.' });
    expect(await value<string>(tasks, 'waitForCode', { inbox, options: {} })).toBe('482913');
  });

  test('a regular expression crosses as text and matches again in Node', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receive(inbox.address, { subject: 'Welcome aboard', text: 'Hello' });
    mock.receive(inbox.address, { subject: 'Code 551204', text: 'Your code: 551204' });
    const email = await value<{ subject: string }>(tasks, 'waitForEmail', { inbox, options: wire({ subject: /^code \d+$/i }) });
    expect(email.subject).toBe('Code 551204');
  });

  test('waitForLink gives the verification link, also when asked by host', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receive(inbox.address, {
      subject: 'Confirm your email',
      html: '<p><a href="https://app.example/help">Help</a> <a href="https://app.example/verify?t=9f2">Confirm my email</a></p>',
    });
    expect(await value<string>(tasks, 'waitForLink', { inbox, options: { host: 'app.example' } })).toBe('https://app.example/verify?t=9f2');
  });

  test('waitForEmail gives the whole email as plain data', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receive(inbox.address, {
      from: 'no-reply@app.example',
      subject: 'Sign in',
      text: 'Your sign-in code is 7031.',
      html: '<p>Your sign-in code is <b>7031</b>. <a href="https://app.example/login?t=1">Sign in</a></p>',
      headers: [{ key: 'message-id', value: '<a1@app.example>' }],
    });
    const email = await value<Record<string, unknown>>(tasks, 'waitForEmail', { inbox, options: {} });
    expect(email).toMatchObject({
      to: inbox.address,
      from: 'no-reply@app.example',
      subject: 'Sign in',
      text: 'Your sign-in code is 7031.',
      code: '7031',
      link: 'https://app.example/login?t=1',
      links: [{ url: 'https://app.example/login?t=1', text: 'Sign in' }],
      headers: [{ key: 'message-id', value: '<a1@app.example>' }],
      truncated: false,
      attachments: [],
      namespace: 'acme7x',
    });
    expect(typeof email.id).toBe('string');
    expect(new Date(email.receivedAt as string).toISOString()).toBe(email.receivedAt);
    // Plain data: it survives JSON, as cy.task sends it.
    expect(JSON.parse(JSON.stringify(email))).toEqual(email);
  });

  test('each wait on an inbox gives the next email: a welcome email, then the code', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receive(inbox.address, { subject: 'Welcome', text: 'Thanks for joining.' });
    mock.receiveLater(300, inbox.address, { subject: 'Your code', text: 'Code: 900417' });
    expect((await value<{ subject: string }>(tasks, 'waitForEmail', { inbox, options: {} })).subject).toBe('Welcome');
    expect((await value<{ subject: string }>(tasks, 'waitForEmail', { inbox, options: {} })).subject).toBe('Your code');
  });

  test('an address works in place of a handle, and shares the handle’s inbox (and what it has seen)', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receive(inbox.address, { subject: 'First', text: 'one' });
    mock.receiveLater(300, inbox.address, { subject: 'Second', text: 'two' });
    expect((await value<{ subject: string }>(tasks, 'waitForEmail', { inbox, options: {} })).subject).toBe('First');
    expect((await value<{ subject: string }>(tasks, 'waitForEmail', { inbox: inbox.address.toUpperCase(), options: {} })).subject).toBe('Second');
  });

  test('a handle from before a restart of the Node side opens its address again', async () => {
    const first = plugin();
    const inbox = await value<InboxHandle>(first, 'createInbox', { options: { tag: 'restart' } });
    const second = plugin();
    mock.receiveLater(300, inbox.address, { subject: 'After the restart', text: 'Code 314159' });
    expect(await value<string>(second, 'waitForCode', { inbox, options: {} })).toBe('314159');
  });

  test('a wait that ends without an email fails with QuickInbox’s own message', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    const error = await failure(tasks, 'waitForCode', { inbox, options: { timeout: 600 } });
    expect(error.name).toBe('QuickInboxError');
    expect(error.code).toBe('TIMEOUT');
    expect(error.message).toContain(inbox.address);
  });

  test('a wrong inbox fails with what to pass', async () => {
    const tasks = plugin();
    expect((await failure(tasks, 'waitForCode', { inbox: 'not-an-address', options: {} })).message).toMatch(/cy\.quickinboxCreateInbox\(\) yielded/);
    expect((await failure(tasks, 'waitForCode', { inbox: { id: 'inbox_0' }, options: {} })).message).toMatch(/cy\.quickinboxCreateInbox\(\) yielded/);
  });

  test('getEmails lists the emails, oldest first; deleteEmails deletes them', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receive(inbox.address, { subject: 'One', text: '1' });
    await new Promise((resolve) => setTimeout(resolve, 1100));
    mock.receive(inbox.address, { subject: 'Two', text: '2' });
    const emails = await value<{ subject: string }[]>(tasks, 'getEmails', { inbox, options: {} });
    expect(emails.map((email) => email.subject)).toEqual(['One', 'Two']);
    expect(await value<number>(tasks, 'deleteEmails', { inbox, options: {} })).toBe(2);
    expect(await value<unknown[]>(tasks, 'getEmails', { inbox, options: {} })).toEqual([]);
  });

  test('since takes an email’s receivedAt as the command yields it, and a bad time fails clearly', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receive(inbox.address, { subject: 'Old', text: 'old' });
    await new Promise((resolve) => setTimeout(resolve, 2100));
    mock.receive(inbox.address, { subject: 'New', text: 'new' });
    const [, newest] = await value<{ subject: string; receivedAt: string }[]>(tasks, 'getEmails', { inbox, options: {} });
    expect(newest!.subject).toBe('New');
    const since = await value<{ subject: string }[]>(tasks, 'getEmails', { inbox, options: { since: newest!.receivedAt } });
    expect(since.map((email) => email.subject)).toEqual(['New']);
    const asMs = await value<{ subject: string }[]>(tasks, 'getEmails', { inbox, options: wire({ since: new Date(newest!.receivedAt) }) });
    expect(asMs.map((email) => email.subject)).toEqual(['New']);
    expect((await failure(tasks, 'getEmails', { inbox, options: { since: 'yesterday' } })).message).toMatch(/since: "yesterday" is not a time/);
  });

  test('expectNoEmail passes when nothing comes, and fails when an email comes', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    expect(await value<null>(tasks, 'expectNoEmail', { inbox, options: { timeout: 500 } })).toBeNull();
    mock.receiveLater(200, inbox.address, { subject: 'Password changed', text: 'Your password was changed.' });
    const error = await failure(tasks, 'expectNoEmail', { inbox, options: { timeout: 3000 } });
    expect(error.message).toMatch(/Password changed/);
  });

  test('getInbox opens an address you chose, and skips the emails already there', async () => {
    const tasks = plugin();
    mock.receive('acme7x.kept@quickinbox.net', { subject: 'Already there', text: 'Code 111111' });
    const inbox = await value<InboxHandle>(tasks, 'inbox', { address: 'acme7x.kept@quickinbox.net' });
    mock.receiveLater(1100, inbox.address, { subject: 'New one', text: 'Code 222222' });
    expect(await value<string>(tasks, 'waitForCode', { inbox, options: {} })).toBe('222222');
  });
});

describe('a task that runs long', () => {
  test('answers that it is still running, and gives its result when asked again', async () => {
    _timing.sliceMs = 300;
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    mock.receiveLater(1200, inbox.address, { subject: 'Late', text: 'Code 777001' });
    const first = await tasks['quickinbox:waitForCode']!({ inbox, options: {} });
    expect(first).toEqual({ pending: expect.stringMatching(/^task_[0-9a-f]{16}$/) });
    let polls = 0;
    let answer = first;
    while ('pending' in answer) {
      polls++;
      answer = await tasks['quickinbox:poll']!({ id: answer.pending });
    }
    expect(polls).toBeGreaterThanOrEqual(2);
    expect(answer).toEqual({ ok: true, value: '777001' });
    // Done tasks are forgotten.
    expect(await tasks['quickinbox:poll']!({ id: (first as { pending: string }).pending })).toMatchObject({ ok: false, error: { message: expect.stringMatching(/no longer running/) } });
  });

  test('is stopped when nobody asks for it again, and stops asking QuickInbox', async () => {
    _timing.sliceMs = 200;
    _timing.abandonedMs = 500;
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    const first = await tasks['quickinbox:waitForCode']!({ inbox, options: { timeout: 20_000 } });
    expect('pending' in first).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 900));
    const seen = mock.requests.length;
    await new Promise((resolve) => setTimeout(resolve, 1500));
    expect(mock.requests.length).toBe(seen);
    expect(await tasks['quickinbox:poll']!({ id: (first as { pending: string }).pending })).toMatchObject({ ok: false });
  });

  test('a quick task answers at once, with no second ask', async () => {
    const tasks = plugin();
    const answer = await tasks['quickinbox:createInbox']!({ options: {} });
    expect(answer).toMatchObject({ ok: true, value: { address: expect.stringContaining('@quickinbox.net') } });
  });
});

describe('text messages', () => {
  test('getPhone opens the number; waitForSmsCode and waitForSms read what comes', async () => {
    const number = mock.addNumber('+15551234567');
    const tasks = plugin();
    const phone = await value<PhoneHandle>(tasks, 'getPhone', {});
    expect(phone).toMatchObject({ number: '+15551234567', numberId: number.id });
    expect(phone.id).toMatch(/^phone_[0-9a-f]{16}$/);
    mock.sendSms(number.id, '+15550001111', 'Your Acme code is 640213', 300);
    expect(await value<string>(tasks, 'waitForSmsCode', { phone, options: {} })).toBe('640213');
    mock.sendSms(number.id, '+15550001111', 'Sign in: https://app.example/l/abc', 300);
    const sms = await value<Record<string, unknown>>(tasks, 'waitForSms', { phone, options: wire({ body: /sign in/i }) });
    expect(sms).toMatchObject({ to: '+15551234567', from: '+15550001111', body: 'Sign in: https://app.example/l/abc', link: 'https://app.example/l/abc', links: ['https://app.example/l/abc'] });
    expect(JSON.parse(JSON.stringify(sms))).toEqual(sms);
  });

  test('a phone handle the plugin does not know fails with what to do', async () => {
    const tasks = plugin();
    expect((await failure(tasks, 'waitForSmsCode', { phone: { id: 'phone_1', number: '+1555' }, options: {} })).message).toMatch(/open it again/);
    expect((await failure(tasks, 'waitForSmsCode', { phone: null, options: {} })).message).toMatch(/cy\.quickinboxGetPhone\(\) yielded/);
  });
});

describe('sending and two-factor codes', () => {
  test('sendEmail sends with the Send API', async () => {
    const tasks = plugin();
    const inbox = await value<InboxHandle>(tasks, 'createInbox', { options: {} });
    const sent = await value<Record<string, unknown>>(tasks, 'sendEmail', { options: { to: inbox.address, subject: 'Hello', text: 'Code 123987' } });
    expect(sent).toMatchObject({ to: inbox.address, subject: 'Hello', from: 'acme7x.sender@quickinbox.net' });
    expect(await value<string>(tasks, 'waitForCode', { inbox, options: {} })).toBe('123987');
  });

  test('totp gives the current code for a Base32 secret', async () => {
    const tasks = plugin();
    const secret = 'JBSWY3DPEHPK3PXP';
    const answer = await value<{ code: string; expiresAt: string }>(tasks, 'totp', { source: secret, options: { minSecondsLeft: 3 } });
    expect(answer.code).toBe(totp(secret, Date.now()));
    expect(Date.parse(answer.expiresAt) - Date.now()).toBeGreaterThan(2000);
  });
});

describe('what crosses from the browser', () => {
  test('regular expressions and dates become plain data; undefined is left out', () => {
    const at = new Date('2026-12-23T10:00:00.000Z');
    expect(toWire({ subject: /code/i, since: at, timeout: undefined, host: 'app.example' }, 'cy.x()')).toEqual({
      subject: { $regexp: 'code', flags: 'i' },
      since: at.getTime(),
      host: 'app.example',
    });
  });

  test('a function or options that are not an object fail with why', () => {
    expect(() => toWire({ filter: () => true }, 'cy.quickinboxWaitForEmail()')).toThrow(/"filter" can't be a function, as the wait runs in Node/);
    expect(() => toWire('code' as never, 'cy.quickinboxWaitForCode()')).toThrow(/takes its options as an object/);
    expect(() => toWire([] as never, 'cy.quickinboxWaitForCode()')).toThrow(/takes its options as an object/);
  });
});
