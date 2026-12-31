/** Where the focus stands once the "every tool" chip is removed, and the Enters the pattern entry leaves alone. */
import type { AgentTemplateTools } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { COMPOSITION_ENTERS } from '@tai42/test-support';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it, vi } from 'vitest';

import { AgentToolsSection } from './AgentToolsSection';
import { renderWithProviders, stubClient } from './test-utils';

function Host() {
  const [tools, setTools] = useState<AgentTemplateTools>('all-readable');
  return (
    <AgentToolsSection
      tools={tools}
      onChange={setTools}
      followsDefault={false}
      retry={undefined}
      onRetryChange={vi.fn()}
      error={undefined}
      disabled={false}
    />
  );
}

it('keeps the focus in the page once the "every tool" chip is removed', async () => {
  const user = userEvent.setup();
  renderWithProviders(
    <FailedRefreshBoundary noun="the agent">
      <Host />
    </FailedRefreshBoundary>,
    stubClient(),
  );
  (await screen.findByRole('button', { name: 'Remove every tool you may read' })).focus();
  await user.keyboard('{Enter}');
  expect(screen.queryByRole('button', { name: 'Remove every tool you may read' })).toBeNull();
  expect(document.body).not.toHaveFocus();
});

it.each(COMPOSITION_ENTERS)(
  'adds no pattern on the Enter that accepts a composed word, sent %s',
  async (_, sent) => {
    renderWithProviders(
      <FailedRefreshBoundary noun="the agent">
        <Host />
      </FailedRefreshBoundary>,
      stubClient(),
    );
    const entry = await screen.findByLabelText('Add a pattern');
    fireEvent.change(entry, { target: { value: 'にほん' } });
    expect(fireEvent.keyDown(entry, { key: 'Enter', ...sent })).toBe(true);
    expect(entry).toHaveValue('にほん');
    fireEvent.keyDown(entry, { key: 'Enter' });
    expect(entry).toHaveValue('');
  },
);
