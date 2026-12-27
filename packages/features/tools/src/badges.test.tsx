import { BADGES_NOTE } from '@tai42/studio-sdk';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { ToolBadges } from './badges';

describe('ToolBadges', () => {
  it('opens the note on the badges at keyboard focus', async () => {
    const user = userEvent.setup();
    render(<ToolBadges badges={['network', 'audited']} />);
    await user.tab();
    const badges = screen.getByRole('group', { name: 'Capability labels: network, audited' });
    expect(badges).toHaveFocus();
    expect(await screen.findByRole('tooltip')).toHaveTextContent(BADGES_NOTE);
    expect(badges).toHaveAccessibleDescription(BADGES_NOTE);
  });
});
