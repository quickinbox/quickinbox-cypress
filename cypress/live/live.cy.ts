// Against the real QuickInbox API (see cypress.live.config.ts). Sends 2 emails.

describe('QuickInbox, for real', () => {
  it('sends an email and reads its code, link and parts', () => {
    const code = String(100000 + Math.floor(Math.random() * 900000));
    cy.quickinboxCreateInbox().then((inbox) => {
      // The label is the test title, shortened to fit an address.
      expect(inbox.address).to.match(/^[a-z0-9]+\.sends-an-email-[a-z0-9-]+@quickinbox\.net$/);
      cy.quickinboxSendEmail({
        to: inbox.address,
        subject: `Your code ${code}`,
        text: `Your verification code is ${code}. Confirm: https://app.example/verify?t=${code}`,
        html: `<p>Your verification code is <b>${code}</b>.</p><p><a href="https://app.example/verify?t=${code}">Confirm my email</a> · <a href="https://app.example/unsubscribe">Unsubscribe</a></p>`,
      }).its('to').should('equal', inbox.address);
      cy.quickinboxWaitForCode(inbox).should('equal', code);
      cy.quickinboxGetEmails(inbox).then((emails) => {
        expect(emails).to.have.length(1);
        const [email] = emails;
        expect(email!.subject).to.equal(`Your code ${code}`);
        expect(email!.code).to.equal(code);
        expect(email!.link).to.equal(`https://app.example/verify?t=${code}`);
        expect(email!.links.map((link) => link.url)).to.include('https://app.example/unsubscribe');
        expect(email!.html).to.contain('Confirm my email');
        expect(Number.isFinite(Date.parse(email!.receivedAt))).to.equal(true);
        // A wait from the email's own time takes it again.
        cy.quickinboxWaitForEmail(inbox, { since: email!.receivedAt, includeSeen: true }).its('id').should('equal', email!.id);
      });
    });
  });

  it('waits for a link by host, sees no other email, and deletes', () => {
    cy.quickinboxCreateInbox().then((inbox) => {
      cy.quickinboxExpectNoEmail(inbox, { timeout: 3000 });
      cy.quickinboxSendEmail({
        to: inbox.address,
        subject: 'Confirm your account',
        html: '<p><a href="https://help.example/faq">Help</a> <a href="https://app.example/confirm?t=42">Confirm</a></p>',
      });
      cy.quickinboxWaitForLink(inbox, { host: 'app.example', subject: /confirm/i }).should('equal', 'https://app.example/confirm?t=42');
      cy.quickinboxDeleteEmails(inbox).should('equal', 1);
      cy.quickinboxGetEmails(inbox).should('have.length', 0);
    });
  });
});
