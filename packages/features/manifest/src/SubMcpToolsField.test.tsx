import { StaticToolDisplayNamesProvider } from '@tai42/studio-sdk/testing';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SubMcpToolsField } from './SubMcpToolsField';
import { renderWithProviders } from './test-utils';

const TOOLS = ['chat.send', 'chat.read', 'files.list'];

function loaded(data: readonly string[]) {
  return {
    data,
    isPending: false,
    isLoadingError: false,
    isRefetchError: false,
    error: null,
    refetch: vi.fn(() => Promise.resolve()),
  };
}

function renderField(
  selected: readonly string[] = [],
  onToggle = vi.fn(),
  toolsQuery: Parameters<typeof SubMcpToolsField>[0]['toolsQuery'] = loaded(TOOLS),
) {
  renderWithProviders(
    <StaticToolDisplayNamesProvider names={{ 'chat.send': 'Send Message' }}>
      <SubMcpToolsField
        toolsQuery={toolsQuery}
        selected={selected}
        toolsError={undefined}
        onToggle={onToggle}
      />
    </StaticToolDisplayNamesProvider>,
    { client: {} },
  );
  return onToggle;
}

describe('SubMcpToolsField', () => {
  it("keeps the checklist and its ticks over a failed re-read, said on the page's line", async () => {
    const refetch = vi.fn(() => Promise.resolve());
    renderField(['chat.read'], vi.fn(), {
      ...loaded(TOOLS),
      isRefetchError: true,
      error: new Error('tools down'),
      refetch,
    });
    expect(screen.getByRole('checkbox', { name: 'chat.read' })).toBeChecked();
    const line = screen.getByRole('alert');
    expect(line).toHaveTextContent('Could not refresh manifest: tools down');
    await userEvent.setup().click(within(line).getByRole('button', { name: 'Retry' }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  it('walls the checklist with the server text when the opening read fails', () => {
    renderField([], vi.fn(), {
      ...loaded([]),
      data: undefined,
      isLoadingError: true,
      error: new Error('tools down'),
    });
    expect(screen.getByText('tools down')).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).toBeNull();
  });

  it('labels each tool with its display label and toggles the raw name', async () => {
    const user = userEvent.setup();
    const onToggle = renderField();
    await user.click(screen.getByRole('checkbox', { name: 'Send Message (chat.send)' }));
    expect(onToggle).toHaveBeenCalledWith('chat.send', true);
  });

  it('narrows the list to tools whose display or raw name contains the filter text', async () => {
    const user = userEvent.setup();
    renderField();
    const filter = screen.getByRole('textbox', { name: 'Filter tools' });

    await user.type(filter, 'MESSAGE');
    expect(screen.getAllByRole('checkbox')).toHaveLength(1);
    expect(screen.getByRole('checkbox', { name: 'Send Message (chat.send)' })).toBeInTheDocument();

    await user.clear(filter);
    await user.type(filter, 'chat.');
    expect(screen.queryByRole('checkbox', { name: 'files.list' })).not.toBeInTheDocument();
    expect(screen.getAllByRole('checkbox')).toHaveLength(2);
  });

  it('keeps Enter in the filter box from submitting the enclosing form', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => {
      event.preventDefault();
    });
    renderWithProviders(
      <form onSubmit={onSubmit}>
        <SubMcpToolsField
          toolsQuery={loaded(TOOLS)}
          selected={[]}
          toolsError={undefined}
          onToggle={vi.fn()}
        />
        <button type="submit">Create</button>
      </form>,
      { client: {} },
    );

    await user.type(screen.getByRole('textbox', { name: 'Filter tools' }), 'chat{Enter}');

    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('says so when no tool matches the filter', async () => {
    const user = userEvent.setup();
    renderField();
    await user.type(screen.getByRole('textbox', { name: 'Filter tools' }), 'zz');
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByRole('status')).toHaveTextContent('No tool matches “zz”.');
  });
});
