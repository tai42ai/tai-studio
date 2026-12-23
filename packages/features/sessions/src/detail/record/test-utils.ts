/** The rows the record's panels draw. */
import { screen } from '@testing-library/react';

/** The labels of the rows on screen, in order. */
export const rowLabels = (): (string | null)[] =>
  screen.getAllByRole('term').map((term) => term.textContent);

/** The value beside a row's label. */
export function rowValue(label: string): HTMLElement {
  const value = screen.getByText(label, { selector: 'dt' }).nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`The row ${label} has no value.`);
  return value;
}
