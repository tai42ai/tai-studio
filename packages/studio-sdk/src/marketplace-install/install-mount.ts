/**
 * Pure model for the install / update window: the env value/secret split and the body
 * assembly.
 */

/** What a version with routes adds to the body. */
export interface RouteChoices {
  route_mounts: Record<string, string>;
  accept_public_routes: boolean;
}

/** The install/update body fields the window contributes. */
export interface InstallExtras extends Partial<RouteChoices> {
  /** The version the preview resolved, so the one written is the one shown. */
  version: string;
  env?: Record<string, string>;
  secret_keys?: string[];
}

/** The plugin as an install names it: its ref, then the version where one is known. */
export function versionedRef(refValue: string, version: string | null): string {
  return version === null ? refValue : `${refValue} v${version}`;
}

/**
 * The env value + secret-key split from the collected inputs: a blank field is
 * omitted (the deployment may already provide it); a filled field is marked secret
 * only when its toggle is ON.
 *
 * The toggle state is SEEDED from the server's per-var `required_env[].secret`, so
 * secret-ness comes from that authority, not a blanket default: a `secret: true`
 * var (an OAuth client secret) is masked, a `secret: false` var (a client id) is
 * not unless the operator turns it on. Keying off `=== true` honors an off toggle
 * and never force-masks — an un-seeded var stays out of the secret band.
 */
export function collectEnv(
  requiredVars: readonly string[],
  values: Record<string, string>,
  secret: Record<string, boolean>,
): { env: Record<string, string>; secretKeys: string[] } {
  const env: Record<string, string> = {};
  const secretKeys: string[] = [];
  for (const name of requiredVars) {
    const value = values[name] ?? '';
    if (value === '') continue;
    env[name] = value;
    if (secret[name] === true) secretKeys.push(name);
  }
  return { env, secretKeys };
}

/**
 * Assemble the install/update body. `routes` is `null` for a version that carries none, whose
 * body names neither bases nor an acceptance. Collected env is attached only when at least one
 * value was filled.
 */
export function buildInstallExtras(
  version: string,
  routes: RouteChoices | null,
  envToCollect: readonly string[],
  envValues: Record<string, string>,
  envSecretMap: Record<string, boolean>,
): InstallExtras {
  const extras: InstallExtras = { version, ...routes };
  const { env, secretKeys } = collectEnv(envToCollect, envValues, envSecretMap);
  if (Object.keys(env).length > 0) {
    extras.env = env;
    extras.secret_keys = secretKeys;
  }
  return extras;
}
