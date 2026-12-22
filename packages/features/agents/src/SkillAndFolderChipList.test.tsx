/** Where the focus stands as the chosen skills and folders are removed. */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { expect, it } from 'vitest';

import { SkillAndFolderChipList } from './SkillAndFolderChipList';

function Host() {
  const [names, setNames] = useState(['guide', 'notes', 'plans']);
  return (
    <section aria-label="Skills">
      <SkillAndFolderChipList
        title="Skills"
        empty="No skills."
        disabled={false}
        chips={names.map((name) => ({
          key: name,
          name,
          reading: 'folder',
          removeLabel: `Remove ${name}`,
          onRemove: () => {
            setNames(names.filter((other) => other !== name));
          },
        }))}
      />
    </section>
  );
}

it('moves the focus to the next chip as one is removed, then to the last, and keeps it in the page', async () => {
  const user = userEvent.setup();
  render(<Host />);
  screen.getByRole('button', { name: 'Remove notes' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Remove plans' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.getByRole('button', { name: 'Remove guide' })).toHaveFocus();
  await user.keyboard('{Enter}');
  expect(screen.queryByRole('button', { name: 'Remove guide' })).toBeNull();
  expect(document.body).not.toHaveFocus();
});
