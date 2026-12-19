import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { makeDetail } from '../reads/test-utils';
import { rowLabels, rowValue } from './test-utils';
import { UsagePanel } from './UsagePanel';

describe('the usage panel', () => {
  it('shows the turns, the tokens and the cost', () => {
    const { usage } = makeDetail(
      {},
      { turns: 12, input_tokens: 48200, output_tokens: 0, cost_usd: 0.84 },
    );
    render(<UsagePanel usage={usage} />);
    expect(screen.getByRole('heading', { name: 'Usage' })).toBeVisible();
    expect(rowLabels()).toEqual(['Turns', 'Input tokens', 'Output tokens', 'Cost']);
    expect(rowValue('Turns')).toHaveTextContent('12');
    expect(rowValue('Input tokens')).toHaveTextContent((48200).toLocaleString());
    expect(rowValue('Output tokens')).toHaveTextContent('0');
    expect(rowValue('Cost')).toHaveTextContent('$0.840');
  });

  it('shows a figure no turn reported as "—"', () => {
    render(<UsagePanel usage={makeDetail().usage} />);
    expect(rowValue('Turns')).toHaveTextContent('0');
    for (const label of ['Input tokens', 'Output tokens', 'Cost']) {
      expect(rowValue(label)).toHaveTextContent('—');
    }
  });
});
