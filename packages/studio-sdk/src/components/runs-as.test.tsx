import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { RunsAs } from './runs-as';

describe('RunsAs', () => {
  it("shows the record's own key", () => {
    render(<RunsAs runsAs="svc-events" owner="alice" />);
    expect(screen.getByText('svc-events').tagName).toBe('CODE');
    expect(screen.queryByText('alice')).toBeNull();
  });

  it('shows the owner of a record with no key of its own', () => {
    render(<RunsAs runsAs={null} owner="alice" />);
    expect(screen.getByText('alice').tagName).toBe('CODE');
  });
});
