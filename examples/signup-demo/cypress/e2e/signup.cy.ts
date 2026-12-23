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
