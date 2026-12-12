import { ApiError } from '@tai42/api-client';
import { FailedRefreshBoundary, type ToolListQuery } from '@tai42/studio-sdk';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { MultiToolPicker } from './MultiToolPicker';

const REFUSED: ToolListQuery = {
  data: undefined,
  isPending: false,
  isError: true,
  isLoadingError: true,
  isRefetchError: false,
  error: new ApiError('forbidden', 403),
  refetch: vi.fn(() => Promise.resolve()),
};

describe('MultiToolPicker', () => {
  it('adds one whole typed name per entry when the session may not list tools', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();
    render(
      <FailedRefreshBoundary noun="the agent defaults">
        <MultiToolPicker query={REFUSED} value={['echo']} onChange={onChange} idPrefix="tools" />
      </FailedRefreshBoundary>,
    );

    const input = screen.getByRole('textbox', { name: 'Add a tool' });
    await user.type(input, 'notify{Enter}');

    expect(onChange).toHaveBeenCalledExactlyOnceWith(['echo', 'notify']);
    expect(input).toHaveValue('');
  });
});
