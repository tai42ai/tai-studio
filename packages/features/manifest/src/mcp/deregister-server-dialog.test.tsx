import { screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { DeregisterConfirmDialog } from './deregister-server-dialog';
import { renderWithProviders } from './test-utils-mcp-servers';

it('says that the entry stays in the manifest and which act attaches the server again', async () => {
  renderWithProviders(
    <DeregisterConfirmDialog
      target="relay"
      onFellShort={vi.fn()}
      onLanded={vi.fn()}
      onClose={vi.fn()}
    />,
    { client: {} },
  );
  expect(await screen.findByRole('dialog')).toHaveTextContent(
    'The entry stays in the manifest: once the server is healthy, Reload configuration on the Settings page attaches it again.',
  );
});
