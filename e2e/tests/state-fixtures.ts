/**
 * Removing the states, templates and presets a suite seeded.
 */
import { type APIRequestContext } from '@playwright/test';

import { gone } from './helpers';

/** A seeded state, the template attached to it, and the preset that binds the state, if any. */
export interface StateFixture {
  readonly state: string;
  readonly template: string;
  readonly preset?: string;
}

/**
 * Delete each fixture's preset, its state (the records and attachments go with it), then its
 * template: each refuses its delete while the one before it stands. Every delete is sent before
 * the first failure raises, so a fixture that cannot be removed leaves no other fixture behind.
 */
export async function removeStateFixtures(
  api: APIRequestContext,
  ...fixtures: readonly StateFixture[]
): Promise<void> {
  const paths = fixtures.flatMap(({ state, template, preset }) => [
    ...(preset === undefined ? [] : [`/api/presets/${preset}`]),
    `/api/states/${state}`,
    `/api/state-templates/${template}`,
  ]);
  const removals = [];
  for (const path of paths) removals.push({ path, response: await api.delete(path) });
  for (const { path, response } of removals) await gone(response, `DELETE ${path}`);
}
