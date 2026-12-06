/**
 * The editor's *Network* section: "Not set" first — the agent stores no `network` and an
 * opener's session takes the opener's reach — then the tiers up to the deployment ceiling
 * (`GET /api/sandbox`'s `policy.egress`), the ceiling marked. A stored tier above a ceiling
 * lowered since stays shown, marked, so the select never reads blank; saving it is refused
 * with the server's text.
 */
import type { AgentNetworkTier } from '@tai42/api-client';
import { errorMessage, ErrorState, Field, Select } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { useSandbox } from './agent-reads';
import { EditorSection } from './EditorSection';

export const NETWORK_NOT_SET_LINE =
  "The opener's reach: the deployment ceiling, or platform tools only for a person so set";

/** The tiers, least open first. */
const TIERS: readonly AgentNetworkTier[] = ['none', 'internal', 'egress'];

/** The select value of "Not set"; Radix refuses an empty value. */
const NOT_SET = 'not-set';

export interface AgentNetworkSectionProps {
  readonly network: AgentNetworkTier | null;
  readonly onChange: (network: AgentNetworkTier | null) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

function isTier(value: string): value is AgentNetworkTier {
  return (TIERS as readonly string[]).includes(value);
}

/** The options up to `ceiling`, the ceiling marked, then a stored tier above it. */
export function networkOptions(ceiling: AgentNetworkTier, stored: AgentNetworkTier | null) {
  const top = TIERS.indexOf(ceiling);
  const options = [
    { value: NOT_SET, label: 'Not set' },
    ...TIERS.slice(0, top + 1).map((tier) => ({
      value: tier,
      label: tier === ceiling ? `${tier} (deployment ceiling)` : tier,
    })),
  ];
  if (stored !== null && TIERS.indexOf(stored) > top) {
    options.push({ value: stored, label: `${stored} (above the deployment ceiling)` });
  }
  return options;
}

/** The deployment ceiling as the section reads it. */
export type NetworkCeiling =
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly ceiling: AgentNetworkTier }
  | { readonly status: 'failed'; readonly message: string; readonly retry?: () => void };

/** The deployment ceiling from `GET /api/sandbox`; a ceiling that is no tier is a failed read. */
export function useNetworkCeiling(): NetworkCeiling {
  const sandbox = useSandbox();
  if (sandbox.isLoadingError) {
    return {
      status: 'failed',
      message: `The deployment ceiling could not be read: ${errorMessage(sandbox.error)}`,
      retry: () => void sandbox.refetch(),
    };
  }
  const ceiling = sandbox.data?.policy.egress;
  if (ceiling === undefined) return { status: 'loading' };
  if (!isTier(ceiling)) {
    return {
      status: 'failed',
      message: `The deployment ceiling ${ceiling} is not a network tier.`,
    };
  }
  return { status: 'ready', ceiling };
}

/** Whether the section draws the network select: a failed ceiling read is drawn in its place. */
export function showsNetworkControl(
  ceiling: NetworkCeiling,
): ceiling is Exclude<NetworkCeiling, { readonly status: 'failed' }> {
  return ceiling.status !== 'failed';
}

export function AgentNetworkSection({
  network,
  onChange,
  error,
  disabled,
}: AgentNetworkSectionProps): ReactNode {
  const read = useNetworkCeiling();
  if (!showsNetworkControl(read)) {
    return (
      <EditorSection id="agent-network" title="Network">
        <ErrorState message={read.message} onRetry={read.retry} />
      </EditorSection>
    );
  }
  return (
    <EditorSection id="agent-network" title="Network">
      <Field label="Network" description={NETWORK_NOT_SET_LINE} error={error}>
        <Select
          // A fresh select once the ceiling is read: a value set under a mounted select before
          // its options mount is reported back as an empty choice.
          key={read.status}
          value={read.status === 'ready' ? (network ?? NOT_SET) : undefined}
          disabled={disabled || read.status === 'loading'}
          placeholder="Loading the deployment ceiling…"
          onValueChange={(next) => {
            onChange(isTier(next) ? next : null);
          }}
          options={read.status === 'ready' ? networkOptions(read.ceiling, network) : []}
        />
      </Field>
    </EditorSection>
  );
}
