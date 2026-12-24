#!/usr/bin/env node
// Refuse a copy of existing code. jscpd finds the clones, by the config it is given; each is
// reported with the two places it stands in.
//
// Usage: node scripts/duplicate-code.mjs <config>

import { getJscpdReport } from 'jscpd';

import { fail } from './gate-error.mjs';
import { REPO_ROOT, runCheck } from './tree-check.mjs';

const placeOf = ({ name, start, end }) => `${name}:${start}-${end}`;

runCheck(import.meta.url, ([config]) => {
  if (!config) fail('name the jscpd config to run');
  const { duplicates, statistics } = getJscpdReport(['--config', config], {
    cwd: REPO_ROOT,
    stdio: ['pipe', 'ignore', 'inherit'],
  });
  if (statistics.total.sources === 0) fail(`${config}: jscpd read no file under ${REPO_ROOT}`);
  return {
    title: `clones by ${config}`,
    found: duplicates.map(
      ({ firstFile, secondFile }) => `${placeOf(firstFile)} and ${placeOf(secondFile)}`,
    ),
  };
});
