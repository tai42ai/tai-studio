import { screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { StreamInteraction } from '../../hooks/interactions-stream';
import { question, renderCard, XSS } from './test-question-card';

describe('ExternalLinkCard — open, then answered', () => {
  it('renders a navigable link while pending, and drops it once answered', async () => {
    const link = question({
      answer_format: 'external',
      question: 'Authorise here',
      format_payload: { url: 'https://example.com/authorise' },
    });
    const { container, update } = renderCard(link);
    expect(screen.getByTestId('external-link')).toBeInTheDocument();
    const anchor = container.querySelector('a');
    expect(anchor).not.toBeNull();
    expect(anchor?.getAttribute('href')).toBe('https://example.com/authorise');

    update({ ...link, answered: true });
    expect(screen.getByTestId('interaction-answered')).toBeInTheDocument();
    expect(screen.queryByTestId('external-link')).not.toBeInTheDocument();
    expect(container.querySelector('a')).toBeNull();
  });
});

describe('server-verified external question — non-actionable pending card', () => {
  const verified = (text: string): StreamInteraction =>
    question({
      answer_format: 'external',
      question: text,
      format_payload: { url: 'https://example.com/authorise' },
      server_verified: true,
    });

  it('renders the "awaiting a verified server callback" card, never an actionable link', async () => {
    const { container } = renderCard(verified('Approve the deploy'));

    expect(screen.getByTestId('verified-callback-pending')).toHaveTextContent(
      'awaiting a verified server callback',
    );
    // Not the clickable external-link card, and no navigable anchor (the browser
    // confirm page is suppressed server-side, so a link would be dead).
    expect(screen.queryByTestId('external-link')).not.toBeInTheDocument();
    expect(container.querySelector('a')).toBeNull();
  });

  it('flips to the answered state when the signed callback resolves it', async () => {
    const pending = verified('Approve the deploy');
    const { update } = renderCard(pending);
    expect(screen.getByTestId('verified-callback-pending')).toBeInTheDocument();

    update({ ...pending, answered: true });
    expect(screen.getByTestId('interaction-answered')).toBeInTheDocument();
    expect(screen.queryByTestId('verified-callback-pending')).not.toBeInTheDocument();
  });

  it('escapes a <script> prompt on the server-verified card — never a live sink', async () => {
    const { container } = renderCard(verified(XSS));

    expect(screen.getByText(XSS)).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
  });

  it('a normal external question (no server_verified) keeps its actionable link', async () => {
    const { container } = renderCard(
      question({
        interaction_id: 'q-ext',
        answer_format: 'external',
        question: 'Authorise here',
        format_payload: { url: 'https://example.com/authorise' },
      }),
    );

    expect(screen.getByTestId('external-link')).toBeInTheDocument();
    expect(container.querySelector('a')).not.toBeNull();
    expect(screen.queryByTestId('verified-callback-pending')).not.toBeInTheDocument();
  });
});

describe('ExternalLinkCard — a malformed payload', () => {
  it('shows the loud notice for a url that is no text, and no anchor', () => {
    const { container } = renderCard(
      question({ answer_format: 'external', question: 'Authorise', format_payload: { url: 42 } }),
    );

    expect(screen.getByTestId('malformed-payload')).toHaveAttribute('role', 'alert');
    expect(container.querySelector('a')).toBeNull();
  });
});

describe('ExternalLinkCard — an unsafe url is never a live sink', () => {
  it('neutralizes a javascript: url in an external question — not a navigable anchor', async () => {
    const { container } = renderCard(
      question({
        interaction_id: 'q-js',
        answer_format: 'external',
        question: 'Bad link',
        format_payload: { url: 'javascript:alert(1)' },
      }),
    );
    // No anchor at all, and the neutralized text marker is present.
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('[data-neutralized="true"]')).not.toBeNull();
    expect(
      within(screen.getByTestId('external-link')).getByText(/javascript:alert/),
    ).toBeInTheDocument();
  });

  it('neutralizes a data: url in an external question — not a navigable anchor', async () => {
    const { container } = renderCard(
      question({
        interaction_id: 'q-data',
        answer_format: 'external',
        question: 'Bad link',
        format_payload: { url: 'data:text/html,<script>alert(1)</script>' },
      }),
    );
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('[data-neutralized="true"]')).not.toBeNull();
    expect(container.querySelector('script')).toBeNull();
  });
});

describe('ExternalLinkCard — caller-set open label', () => {
  it('draws wording.answer.open as the open-button label', async () => {
    renderCard(
      question({
        interaction_id: 'q-link',
        answer_format: 'external',
        question: 'Authorise here',
        format_payload: { url: 'https://example.com/authorise' },
        wording: { answer: { open: 'Open the survey' } },
      }),
    );
    expect(screen.getByRole('link', { name: 'Open the survey' })).toBeInTheDocument();
  });
});
