import { describe, expect, it } from 'vitest';

import { installEnvBands } from './install-env';

describe('installEnvBands', () => {
  it('locks a var the preview marks secret', () => {
    const { secretMap, lockedSecret } = installEnvBands(
      ['TOKEN', 'ID'],
      [
        { name: 'TOKEN', secret: true },
        { name: 'ID', secret: false },
      ],
      {},
    );
    expect(secretMap).toEqual({ TOKEN: true, ID: false });
    expect(lockedSecret).toEqual({ TOKEN: true, ID: false });
  });

  it('marks a free var the operator turned on, unlocked', () => {
    const { secretMap, lockedSecret } = installEnvBands(['ID'], [{ name: 'ID', secret: false }], {
      ID: true,
    });
    expect(secretMap).toEqual({ ID: true });
    expect(lockedSecret).toEqual({ ID: false });
  });
});
