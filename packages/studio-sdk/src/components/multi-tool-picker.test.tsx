import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { FailedRefreshBoundary } from './failed-refresh-notice';
import { MultiToolPicker } from './multi-tool-picker';
import { forbiddenRead, stubQuery } from './test-picker-reads';
import type { ToolListQuery } from './tool-picker';

const REFUSED: ToolListQuery = stubQuery(forbiddenRead);

describe('MultiToolPicker', () => {
  it('adds one whole typed name per entry when the session may not list tools', async () => {
    const user = userEvent.setup({ delay: null });
    const onChange = vi.fn();
    render(
      <FailedRefreshBoundary noun="the form">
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
        <FailedRefreshBoundary noun="the form">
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
