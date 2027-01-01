import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { AgentLimitLine, AppLimitLine, limitLine } from './limit-lines';
import { limits, renderWithProviders, stubClient } from './test-utils';

const PENDING = { isLoadingError: false, error: null, data: undefined };

describe('limitLine', () => {
  it('says nothing while the read is pending', () => {
    expect(limitLine('agent', PENDING)).toBeNull();
  });
});

describe.each([
  { of: 'agents', Line: AgentLimitLine, line: '12 of 20 agents', failed: 'Your agent limit' },
  { of: 'apps', Line: AppLimitLine, line: '2 of 5 apps', failed: 'Your app limit' },
])("the $of' limit line", ({ Line, line, failed }) => {
  it('states what the caller has against the limit', async () => {
    const held = { ...limits(12, 20), max_apps: { limit: 5, used: 2 } };
    renderWithProviders(<Line />, stubClient({ getMyLimits: () => Promise.resolve(held) }));
    expect(await screen.findByText(line)).toBeInTheDocument();
  });

  it('states a failed opening read', async () => {
    const getMyLimits = () => Promise.reject(new Error('limits store down'));
    renderWithProviders(<Line />, stubClient({ getMyLimits }));
    expect(
      await screen.findByText(`${failed} could not be loaded: limits store down`),
    ).toBeInTheDocument();
  });
});
