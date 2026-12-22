import { ApiError } from '@tai42/api-client';
import { FailedRefreshBoundary, type ToolListQuery } from '@tai42/studio-sdk';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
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

  it('moves the focus to the next tool as one is removed, then to the last, and keeps it in the page', async () => {
    const user = userEvent.setup({ delay: null });
    function Host() {
      const [tools, setTools] = useState(['echo', 'notify', 'search']);
      return (
        <FailedRefreshBoundary noun="the agent defaults">
          <MultiToolPicker query={REFUSED} value={tools} onChange={setTools} idPrefix="tools" />
        </FailedRefreshBoundary>
      );
    }
    render(<Host />);
    screen.getByRole('button', { name: 'Remove tool notify' }).focus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove tool search' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.getByRole('button', { name: 'Remove tool echo' })).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(screen.queryByRole('button', { name: 'Remove tool echo' })).toBeNull();
    expect(document.body).not.toHaveFocus();
  });
});
