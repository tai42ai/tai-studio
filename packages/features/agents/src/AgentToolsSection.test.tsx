/** Where the focus stands once the "every tool" chip is removed. */
import type { AgentTemplateTools } from '@tai42/api-client';
import { FailedRefreshBoundary } from '@tai42/studio-sdk';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { AgentToolsSection } from './AgentToolsSection';
import { renderWithProviders, stubClient } from './test-utils';

function Host() {
  const [tools, setTools] = useState<AgentTemplateTools>('all-readable');
  return (
    <AgentToolsSection
      tools={tools}
      onChange={setTools}
      followsDefault={false}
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
