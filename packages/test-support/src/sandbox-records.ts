/** A sandbox profile as the server answers it, for a test to set the facts it is about. */
import type { SandboxProfile } from '@tai42/api-client';

/** A private profile owned by `u-test`, every limit at its default. */
export function sandboxProfile(overrides: Partial<SandboxProfile> = {}): SandboxProfile {
  return {
    name: 'small',
    description: '',
    network: null,
    cpu: null,
    memory_mb: null,
    disk_class: null,
    idle_seconds: 1800,
    owner: 'u-test',
    visibility: 'private',
    shared_with: null,
    enabled: true,
    created_at: '2026-07-11T00:00:00Z',
    updated_at: '2026-07-11T00:00:00Z',
    transferred_at: null,
    transferred_by: null,
    ...overrides,
  };
}
