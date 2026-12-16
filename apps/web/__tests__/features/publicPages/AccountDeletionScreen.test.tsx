import { render, screen } from '@testing-library/react';

import { LEGAL_CONTACT, LEGAL_ENTITY } from '@nextkin/shared/legal';

import { AccountDeletionScreen } from '@/features/publicPages/AccountDeletionScreen';

/**
 * The page Google Play's Data safety form links to (§300): it must name the app and developer,
 * give a way to ask for deletion without the app, and say what goes and how fast. The numbers
 * match the privacy policy's "How long we keep it".
 */
describe('AccountDeletionScreen', () => {
  it('names the developer and gives an email request that needs no app', () => {
    render(<AccountDeletionScreen />);

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Delete your NextKin account',
    );
    expect(document.body).toHaveTextContent(`NextKin is an app by ${LEGAL_ENTITY}`);
    expect(screen.getByRole('link', { name: LEGAL_CONTACT })).toHaveAttribute(
      'href',
      `mailto:${LEGAL_CONTACT}?subject=Delete%20my%20NextKin%20account`,
    );
    expect(document.body).not.toHaveTextContent('privacy@nextkin.ai');
  });

  it('says what is deleted and kept, with the policy’s periods', () => {
    render(<AccountDeletionScreen />);

    expect(document.body).toHaveTextContent('live systems within 30 days');
    expect(document.body).toHaveTextContent('within 35 days');
    expect(document.body).toHaveTextContent('Records of payments');
  });
});
