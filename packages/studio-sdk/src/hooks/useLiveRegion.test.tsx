import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { expect, it } from 'vitest';

import { useLiveRegion } from './useLiveRegion';

function Saves(): ReactNode {
  const { announce, retract, region } = useLiveRegion('announcer');
  const acts = {
    Save: () => {
      announce('alerts saved');
    },
    'Save another': () => {
      announce('status saved');
    },
    'Take back': () => {
      retract('alerts saved');
    },
  };
  return (
    <>
      {Object.entries(acts).map(([name, act]) => (
        <button key={name} type="button" onClick={act}>
          {name}
        </button>
      ))}
      {region}
    </>
  );
}

const press = (name: string): Promise<void> =>
  userEvent.setup().click(screen.getByRole('button', { name }));

it('stands empty from the start and says the same words again as a change', async () => {
  render(<Saves />);
  const region = screen.getByTestId('announcer');
  expect(region).toHaveAttribute('aria-live', 'polite');
  expect(region).toBeEmptyDOMElement();

  await press('Save');
  expect(region).toHaveTextContent('alerts saved');
  const first = region.firstChild;

  await press('Save');
  expect(screen.getByTestId('announcer')).toBe(region);
  expect(region).toHaveTextContent('alerts saved');
  expect(region.firstChild).not.toBe(first);
});

it('takes back the words it still says, and leaves newer ones', async () => {
  render(<Saves />);
  const region = screen.getByTestId('announcer');
  await press('Save');
  await press('Take back');
  expect(region).toBeEmptyDOMElement();

  await press('Save');
  await press('Save another');
  await press('Take back');
  expect(region).toHaveTextContent('status saved');
});
