/**
 * The text beside a connection's state badge, in its connector's words, and the vendor
 * line, which follows its own rule in both.
 */
import type { ConnectionView } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { VENDOR_GRANT_LIVE } from './connection-text';
import { GENERIC_WORDS, signInWords } from './connection-words';
import { StateBadge } from './state-badge';
import { connection } from './test-utils';

const SIGN_IN_WORDS = signInWords(['acme-agent']);
const REPLACED = "replaced by Bob's shared connection on 2026-12-01";

interface Case {
  readonly of: string;
  readonly record: Partial<ConnectionView>;
  readonly text: string;
}

describe("the state text of a kind's sign-in connection", () => {
  it.each<Case>([
    {
      of: 'a connected one with its account',
      record: {},
      text: 'ConnectedSigned in as alice@acme.example',
    },
    {
      of: 'a connected one whose account is not known',
      record: { account_identity: null },
      text: 'ConnectedSigned in',
    },
    {
      of: 'an expired one',
      record: { state: 'expired' },
      text: 'ExpiredSign-in expired. Sign in again to keep your sessions running.',
    },
    {
      of: 'a revoked one',
      record: { state: 'revoked' },
      text: 'RevokedSigned out at the vendor.',
    },
    {
      of: 'a revoked one that says why',
      record: { state: 'revoked', state_text: REPLACED },
      text: `Revoked${REPLACED}`,
    },
    {
      of: 'a failing one',
      record: { state: 'error', state_text: 'the refresh was refused' },
      text: 'Errorthe refresh was refused',
    },
    { of: 'a failing one with no text', record: { state: 'error' }, text: 'Error' },
  ])('reads $of', ({ record, text }) => {
    const { container } = render(
      <StateBadge connection={connection(record)} words={SIGN_IN_WORDS} />,
    );
    expect(container.textContent).toBe(text);
  });
});

describe('the state text of every other connection', () => {
  it.each<Case>([
    { of: 'none where the record has none', record: {}, text: 'Connected' },
    { of: 'none for an expired one', record: { state: 'expired' }, text: 'Expired' },
    {
      of: "the record's own",
      record: { state: 'revoked', state_text: REPLACED },
      text: `Revoked${REPLACED}`,
    },
  ])('is $of', ({ record, text }) => {
    const { container } = render(
      <StateBadge connection={connection(record)} words={GENERIC_WORDS} />,
    );
    expect(container.textContent).toBe(text);
  });
});

describe('the vendor line', () => {
  const live = connection({ state: 'revoked', vendor_revocation: 'failed' });

  it.each([
    ['the sign-in words', SIGN_IN_WORDS],
    ['the generic words', GENERIC_WORDS],
  ])('stands under %s where the grant is live and the line is asked for', (_, words) => {
    const { rerender } = render(<StateBadge connection={live} words={words} showVendorLine />);
    expect(screen.getByRole('status')).toHaveTextContent(VENDOR_GRANT_LIVE);
    rerender(<StateBadge connection={live} words={words} />);
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });
});
