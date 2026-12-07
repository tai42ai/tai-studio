/**
 * The read-failure classifiers key on the skeleton's pinned error code: a 400 is
 * shared by unrelated client faults, so the status alone never names a surface.
 */
import { ApiError } from '@tai42/api-client';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import {
  isReadNotServed,
  isReadNotSupported,
  ReadNotServedNotice,
  ReadNotSupported,
} from './read-support';
import { renderWithProviders } from './test-utils';

describe('isReadNotServed', () => {
  it('is true for the not-served code', () => {
    expect(
      isReadNotServed(
        new ApiError('Measure p99 is not served.', 400, 'monitoring-read-not-served'),
      ),
    ).toBe(true);
  });

  it('is false for a plain 400, the other read code and a non-api error', () => {
    expect(isReadNotServed(new ApiError('bad input', 400))).toBe(false);
    expect(isReadNotServed(new ApiError('cannot read', 501, 'monitoring-read-not-supported'))).toBe(
      false,
    );
    expect(isReadNotServed(new Error('monitoring-read-not-served'))).toBe(false);
  });

  it('is not mistaken for the read-not-supported failure', () => {
    const notServed = new ApiError('x', 400, 'monitoring-read-not-served');
    expect(isReadNotSupported(notServed)).toBe(false);
  });
});

describe('ReadNotSupported', () => {
  it('names what a read-capable monitoring plugin brings', () => {
    renderWithProviders(<ReadNotSupported />, { client: {} });
    expect(
      screen.getByText(
        'The installed monitoring backend does not support reading. Install a read-capable monitoring plugin to see traces and metrics here.',
      ),
    ).toBeInTheDocument();
  });
});

describe('ReadNotServedNotice', () => {
  it('announces the heading and the backend message verbatim', () => {
    render(<ReadNotServedNotice message={'Line one.\nLine two.'} />);
    const notice = screen.getByRole('alert');
    expect(notice).toHaveAttribute('data-testid', 'observability-read-not-served');
    expect(notice).toHaveTextContent('This request is not served by the monitoring backend');
    expect(screen.getByText(/Line one\.\s+Line two\./)).toHaveStyle({ whiteSpace: 'pre-wrap' });
  });
});
