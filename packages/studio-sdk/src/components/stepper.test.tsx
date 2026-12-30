import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { Stepper, type StepperStatus, type StepperStep } from './stepper';
import { appliesAtEveryWidth, readRules } from './test-css-reader';

const STEPS: readonly StepperStep[] = [
  { id: 'connect', label: 'Connect', status: 'done' },
  { id: 'pick', label: 'Pick tools', status: 'current' },
  { id: 'done', label: 'Done', status: 'upcoming' },
];

/** The selector of the steps the narrow layout hides, as the shipped sheet declares it. */
function narrowHiddenSelector(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  const selectors = readRules(readFileSync(resolve(here, 'components.css'), 'utf8'))
    .filter((rule) => !appliesAtEveryWidth(rule.context) && rule.body.includes('clip-path'))
    .flatMap((rule) => rule.selectors)
    .filter((selector) => selector.startsWith('.tai-stepper-step'));
  const [selector] = selectors;
  if (selector === undefined || selectors.length > 1) {
    throw new Error(`expected one hidden stepper selector, found ${String(selectors.length)}`);
  }
  return selector;
}

/** The text of every step the narrow layout still shows. */
function narrowShownSteps(): (string | null)[] {
  const hidden = narrowHiddenSelector();
  return screen
    .getAllByRole('listitem')
    .filter((item) => !item.matches(hidden))
    .map((item) => item.textContent);
}

describe('Stepper', () => {
  it('draws a named nav over an ordered list, one item per step', () => {
    render(<Stepper aria-label="Connection steps" steps={STEPS} />);
    const nav = screen.getByRole('navigation', { name: 'Connection steps' });
    const items = screen.getAllByRole('listitem');
    expect(nav).toContainElement(items[0] ?? null);
    expect(items).toHaveLength(3);
  });

  it('marks only the current step with aria-current="step"', () => {
    render(<Stepper aria-label="Connection steps" steps={STEPS} />);
    const items = screen.getAllByRole('listitem');
    expect(items[0]).not.toHaveAttribute('aria-current');
    expect(items[1]).toHaveAttribute('aria-current', 'step');
    expect(items[2]).not.toHaveAttribute('aria-current');
  });

  it('says each state in text, never by colour alone', () => {
    render(
      <Stepper
        aria-label="Steps"
        steps={[
          { id: 'a', label: 'One', status: 'done' },
          { id: 'b', label: 'Two', status: 'error' },
          { id: 'c', label: 'Three', status: 'current' },
          { id: 'd', label: 'Four', status: 'upcoming' },
        ]}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items[0]).toHaveTextContent('completed');
    expect(items[1]).toHaveTextContent('failed');
    expect(items[2]).toHaveTextContent('current step');
    expect(items[3]).toHaveTextContent('not started');
  });

  it('names the current position for the narrow layout', () => {
    render(<Stepper aria-label="Connection steps" steps={STEPS} />);
    expect(screen.getAllByRole('listitem')[1]).toHaveTextContent('Step 2 of 3: Pick tools');
  });

  it('shows the current step alone in the narrow layout, beside a failed one too', () => {
    render(
      <Stepper
        aria-label="Steps"
        steps={[
          { id: 'a', label: 'One', status: 'error' },
          { id: 'b', label: 'Two', status: 'current' },
          { id: 'c', label: 'Three', status: 'upcoming' },
        ]}
      />,
    );
    expect(narrowShownSteps()).toEqual(['2Step 2 of 3: Two, current step']);
  });

  it('shows the failed step in the narrow layout when no step is current', () => {
    render(
      <Stepper
        aria-label="Steps"
        steps={[
          { id: 'a', label: 'One', status: 'done' },
          { id: 'b', label: 'Two', status: 'error' },
          { id: 'c', label: 'Three', status: 'upcoming' },
        ]}
      />,
    );
    expect(narrowShownSteps()).toEqual(['Step 2 of 3: Two, failed']);
    expect(screen.getAllByRole('listitem')[1]).not.toHaveAttribute('aria-current');
  });

  it.each<[string, [StepperStatus, StepperStatus, StepperStatus], string]>([
    ['the last step when all are done', ['done', 'done', 'done'], 'Step 3 of 3: Three, completed'],
    [
      'the first step when none has started',
      ['upcoming', 'upcoming', 'upcoming'],
      '1Step 1 of 3: One, not started',
    ],
    [
      'the first step not done when the list is between steps',
      ['done', 'upcoming', 'upcoming'],
      '2Step 2 of 3: Two, not started',
    ],
  ])('shows %s in the narrow layout', (_which, [one, two, three], shown) => {
    render(
      <Stepper
        aria-label="Steps"
        steps={[
          { id: 'a', label: 'One', status: one },
          { id: 'b', label: 'Two', status: two },
          { id: 'c', label: 'Three', status: three },
        ]}
      />,
    );
    expect(narrowShownSteps()).toEqual([shown]);
    for (const item of screen.getAllByRole('listitem')) {
      expect(item).not.toHaveAttribute('aria-current');
    }
  });

  it('draws no button without onStepSelect', () => {
    render(<Stepper aria-label="Connection steps" steps={STEPS} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('makes only done steps buttons that select their id by click and keyboard', async () => {
    const user = userEvent.setup();
    const onStepSelect = vi.fn();
    render(<Stepper aria-label="Connection steps" steps={STEPS} onStepSelect={onStepSelect} />);
    // `getByRole` throws unless exactly one button renders: only the done step is one.
    const button = screen.getByRole('button');
    await user.click(button);
    expect(onStepSelect).toHaveBeenLastCalledWith('connect');
    button.focus();
    await user.keyboard('{Enter}');
    expect(onStepSelect).toHaveBeenCalledTimes(2);
  });
});
