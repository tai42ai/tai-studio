import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { PublicationVersionCell } from './publication-version-cell';

describe('PublicationVersionCell', () => {
  it('shows the live version alone while no test version stands', () => {
    const { container } = render(<PublicationVersionCell live_version={1} test_version={null} />);
    expect(container).toHaveTextContent(/^v1$/);
  });

  it('shows the test version beside the live one', () => {
    const { container } = render(<PublicationVersionCell live_version={3} test_version={4} />);
    expect([...container.querySelectorAll('.tai-row > span')].map((e) => e.textContent)).toEqual([
      'v3',
      'test v4',
    ]);
  });
});
