import type { InboxHandle, QuickInboxEmail } from '../../dist/index.js';

/** Makes the stand-in server receive an email for an address (after `delayMs`). */
function receive(address: string, email: Record<string, unknown>, delayMs = 0): void {
  cy.task('mock:receive', { address, email, delayMs });
}

/**
 * Expects the test's commands to fail with a message that matches. Call `didNotFail()` after
 * them: if they passed, its own failure doesn't match, so the test fails.
 */
function expectFailure(matcher: RegExp, check?: (error: Error & { code?: string }) => void): void {
  cy.on('fail', (error: Error & { code?: string }) => {
    expect(error.message).to.match(matcher);
    check?.(error);
    return false;
  });
}

function didNotFail(): void {
  cy.then(() => {
    throw new Error('the command did not fail');
  });
}

describe('email', () => {
  it('Sign up gets the code', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      expect(inbox.address).to.match(/^acme7x\.sign-up-gets-the-code-[a-z0-9]+@quickinbox\.net$/);
      receive(inbox.address, { subject: 'Your code', text: 'Your verification code is 482913.' }, 300);
      cy.quickinboxWaitForCode(inbox).should('equal', '482913');
    });
  });

  it('chains off the inbox', () => {
    cy.quickinboxCreateInbox({ tag: 'chain-target' }).as('inbox');
    cy.get<InboxHandle>('@inbox').then((inbox) => receive(inbox.address, { subject: 'Your code', text: 'Code: 135792' }, 300));
    cy.get<InboxHandle>('@inbox').quickinboxWaitForCode().should('equal', '135792');
  });

  it('takes an address in place of the inbox', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'Your code', text: 'Code 246810' }, 300);
      cy.quickinboxWaitForCode(inbox.address).should('equal', '246810');
    });
  });

  it('matches a subject with a regular expression, and yields the whole email', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'Welcome aboard', text: 'Hello' });
      receive(inbox.address, { from: 'no-reply@app.example', subject: 'Code 551204', html: '<p>Your code: <b>551204</b> <a href="https://app.example/in?t=2">Sign in</a></p>' });
      cy.quickinboxWaitForEmail(inbox, { subject: /^code \d+$/i }).then((email: QuickInboxEmail) => {
        expect(email.subject).to.equal('Code 551204');
        expect(email.from).to.equal('no-reply@app.example');
        expect(email.code).to.equal('551204');
        expect(email.link).to.equal('https://app.example/in?t=2');
        expect(email.links).to.deep.equal([{ url: 'https://app.example/in?t=2', text: 'Sign in' }]);
        expect(Date.parse(email.receivedAt)).to.be.a('number');
      });
    });
  });

  it('gets the link by host', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, {
        subject: 'Confirm your email',
        html: '<a href="https://app.example/help">Help</a> <a href="https://app.example/verify?t=9f2">Confirm my email</a>',
      }, 300);
      cy.quickinboxWaitForLink(inbox, { host: 'app.example' }).should('equal', 'https://app.example/verify?t=9f2');
    });
  });

  it('waits for the next email each time: the welcome email, then the code', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'Welcome', text: 'Thanks for joining.' });
      receive(inbox.address, { subject: 'Your code', text: 'Code: 900417' }, 500);
      cy.quickinboxWaitForEmail(inbox).its('subject').should('equal', 'Welcome');
      cy.quickinboxWaitForCode(inbox).should('equal', '900417');
    });
  });

  it('gets the emails, oldest first, and deletes them', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'One', text: '1' });
      cy.wait(1100);
      cy.then(() => receive(inbox.address, { subject: 'Two', text: '2' }));
      cy.quickinboxGetEmails(inbox).then((emails) => expect(emails.map((email) => email.subject)).to.deep.equal(['One', 'Two']));
      cy.quickinboxDeleteEmails(inbox).should('equal', 2);
      cy.quickinboxGetEmails(inbox).should('have.length', 0);
    });
  });

  it('since takes a yielded receivedAt', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'Old', text: 'old' });
      cy.wait(2100);
      cy.then(() => receive(inbox.address, { subject: 'New', text: 'new' }));
      cy.quickinboxGetEmails(inbox).then((emails) => {
        cy.quickinboxGetEmails(inbox, { since: emails[1]!.receivedAt }).then((since) => expect(since.map((email) => email.subject)).to.deep.equal(['New']));
        cy.quickinboxGetEmails(inbox, { since: new Date(emails[1]!.receivedAt) }).should('have.length', 1);
      });
    });
  });

  it('expectNoEmail passes when nothing comes', () => {
    cy.quickinboxCreateInbox().quickinboxExpectNoEmail({ timeout: 800 }).should('equal', null);
  });

  it('a wait that runs longer than one answer is asked for again', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'Late', text: 'Code 777001' }, 4000);
      cy.quickinboxWaitForCode(inbox, { timeout: 7000 }).should('equal', '777001');
    });
  });

  it('a wait is not cut by Cypress’s own command and task timeouts', { defaultCommandTimeout: 1000, taskTimeout: 1000 }, () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'Later', text: 'Code 808080' }, 5000);
      cy.quickinboxWaitForCode(inbox, { timeout: 8000 }).should('equal', '808080');
    });
  });

  it('opens an address you chose, skipping what was already there', () => {
    receive('acme7x.kept@quickinbox.net', { subject: 'Already there', text: 'Code 111111' });
    cy.wait(1100);
    cy.quickinboxGetInbox('acme7x.kept@quickinbox.net').then((inbox) => {
      receive(inbox.address, { subject: 'New one', text: 'Code 222222' }, 300);
      cy.quickinboxWaitForCode(inbox).should('equal', '222222');
    });
  });

  it('sends an email with the Send API', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      cy.quickinboxSendEmail({ to: inbox.address, subject: 'Hello', text: 'Code 123987' }).then((sent) => {
        expect(sent.to).to.equal(inbox.address);
        expect(sent.from).to.equal('acme7x.sender@quickinbox.net');
      });
      cy.quickinboxWaitForCode(inbox).should('equal', '123987');
    });
  });
});

describe('failures', () => {
  it('a wait with no email fails with QuickInbox’s message', () => {
    expectFailure(/acme7x\.a-wait-with-no-email/, (error) => {
      expect(error.name).to.equal('QuickInboxError');
      expect(error.code).to.equal('TIMEOUT');
    });
    cy.quickinboxCreateInbox().quickinboxWaitForCode({ timeout: 600 });
    didNotFail();
  });

  it('expectNoEmail fails when an email comes', () => {
    expectFailure(/Password changed/);
    cy.quickinboxCreateInbox().then((inbox) => {
      receive(inbox.address, { subject: 'Password changed', text: 'Your password was changed.' }, 200);
      cy.quickinboxExpectNoEmail(inbox, { timeout: 3000 });
    });
    didNotFail();
  });

  it('a filter function fails with why', () => {
    expectFailure(/"filter" can't be a function, as the wait runs in Node/);
    cy.quickinboxCreateInbox().then((inbox) => {
      cy.quickinboxWaitForEmail(inbox, { filter: () => true } as never);
    });
    didNotFail();
  });

  it('a command with no inbox fails with what to pass', () => {
    expectFailure(/cy\.quickinboxWaitForCode\(\) needs an inbox/);
    cy.quickinboxWaitForCode(undefined as never);
    didNotFail();
  });

  it('getInbox without an address fails with an example', () => {
    expectFailure(/takes an email address/);
    cy.quickinboxGetInbox('not an address');
    didNotFail();
  });
});

describe('text messages and two-factor codes', () => {
  it('gets the code of a text message', () => {
    cy.task<number>('mock:addNumber', '+15551234567').then((numberId) => {
      cy.quickinboxGetPhone().then((phone) => {
        expect(phone.number).to.equal('+15551234567');
        cy.task('mock:sms', { numberId, from: '+15550001111', body: 'Your Acme code is 640213', delayMs: 300 });
        cy.quickinboxWaitForSmsCode(phone).should('equal', '640213');
        cy.task('mock:sms', { numberId, from: '+15550001111', body: 'Sign in: https://app.example/l/abc', delayMs: 300 });
        cy.wrap(phone).quickinboxWaitForSmsLink().should('equal', 'https://app.example/l/abc');
        cy.quickinboxGetSmsMessages(phone).should('have.length', 2);
      });
    });
  });

  it('gets the current two-factor code for a secret', () => {
    cy.quickinboxTotpCode('JBSWY3DPEHPK3PXP', { minSecondsLeft: 3 }).then((code) => {
      expect(code).to.match(/^\d{6}$/);
      cy.task('mock:totp', 'JBSWY3DPEHPK3PXP').should('equal', code);
    });
  });
});
