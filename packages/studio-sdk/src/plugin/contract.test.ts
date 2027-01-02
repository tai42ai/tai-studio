import { execFileSync } from 'node:child_process';

import { describe, expect, it } from 'vitest';

import * as contract from './contract';

describe('@tai42/studio-sdk/plugin-contract', () => {
  it('loads from the built package in plain Node', () => {
    const script =
      "import * as contract from '@tai42/studio-sdk/plugin-contract'; console.log(JSON.stringify(contract));";
    const printed = execFileSync(process.execPath, ['--input-type=module', '--eval', script], {
      cwd: import.meta.dirname,
      encoding: 'utf8',
    });
    expect(JSON.parse(printed)).toEqual(JSON.parse(JSON.stringify(contract)));
  });
});
