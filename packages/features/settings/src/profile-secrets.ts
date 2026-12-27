/**
 * The settings-profile data types and the CLIENT-SIDE secret masking for the
 * Profiles tab: a value is masked whenever the profile marks its key secret OR a
 * settings class owns it as secret (the secret-mask union).
 */
import type { ApiClient } from '@tai42/api-client';

import type { OwnedSecrets } from './settings-secrets';

/** The stored profile document (`{ description, env, secret_keys }`). */
export type ProfileBody = Awaited<ReturnType<ApiClient['getSettingsProfile']>>;
export type ProfileDiff = Awaited<ReturnType<ApiClient['diffSettingsProfile']>>;
export type ApplyResponse = Awaited<ReturnType<ApiClient['applySettingsProfile']>>;
export type ProfileVersion = Awaited<ReturnType<ApiClient['getSettingsProfileVersion']>>;

/** The masked stand-in for a secret value — display only; the real value never renders. */
export const MASK = '••••••';

/** The secret-mask union: a key is masked when the settings class owns it as secret OR the profile marks it secret. */
function isSecretKey(
  key: string,
  secretKeys: ReadonlySet<string>,
  ownedSecret: OwnedSecrets,
): boolean {
  return (ownedSecret.get(key) ?? false) || secretKeys.has(key);
}

/**
 * Profile bodies with every secret env value replaced by the mask — a read view. Where the
 * bodies hold more than one value of a secret, its masks number them in the bodies' order,
 * so two bodies compare as changed exactly where the values differ.
 */
export function maskBodies(bodies: readonly ProfileBody[], ownedSecret: OwnedSecrets): unknown[] {
  const secretsOf = bodies.map((body) => {
    const marked = new Set(body.secret_keys);
    return Object.entries(body.env).filter(([key]) => isSecretKey(key, marked, ownedSecret));
  });
  const values = new Map<string, string[]>();
  for (const [key, value] of secretsOf.flat()) {
    const known = values.get(key) ?? [];
    if (!known.includes(value)) values.set(key, [...known, value]);
  }
  const maskOf = (key: string, value: string): string => {
    const known = values.get(key) ?? [];
    return known.length > 1 ? `${MASK} (value ${String(known.indexOf(value) + 1)})` : MASK;
  };
  return bodies.map((body, index) => {
    const masked = (secretsOf[index] ?? []).map(([key, value]) => [key, maskOf(key, value)]);
    return {
      description: body.description,
      env: { ...body.env, ...(Object.fromEntries(masked) as Record<string, string>) },
      secret_keys: body.secret_keys,
    };
  });
}

/**
 * The diff carries REAL env values (secret route). The preview masks every value —
 * the key names and the recycle list are the actionable safety information, and the change kind is spelled out by `JsonDiff` from the masked
 * before/after (`was`/`now` differ, so a changed key never collapses to no row).
 */
export function maskedDiffSides(diff: ProfileDiff): { before: unknown; after: unknown } {
  const before: Record<string, string> = {};
  const after: Record<string, string> = {};
  for (const key of diff.removed) before[key] = MASK;
  for (const key of diff.added) after[key] = MASK;
  for (const change of diff.changed) {
    before[change.key] = `${MASK} (was)`;
    after[change.key] = `${MASK} (now)`;
  }
  return { before, after };
}
