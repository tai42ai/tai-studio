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

export function AgentNetworkSection({
  network,
  onChange,
  error,
  disabled,
}: AgentNetworkSectionProps): ReactNode {
  const sandbox = useSandbox();
  if (sandbox.isError) {
    return (
      <EditorSection id="agent-network" title="Network">
        <ErrorState
          message={`The deployment ceiling could not be read: ${errorMessage(sandbox.error)}`}
          onRetry={() => void sandbox.refetch()}
        />
      </EditorSection>
    );
  }
  const ceiling = sandbox.data?.policy.egress;
  if (ceiling !== undefined && !isTier(ceiling)) {
    return (
      <EditorSection id="agent-network" title="Network">
        <ErrorState message={`The deployment ceiling ${ceiling} is not a network tier.`} />
      </EditorSection>
    );
  }
  return (
    <EditorSection id="agent-network" title="Network">
      <Field label="Network" description={NETWORK_NOT_SET_LINE} error={error}>
        <Select
          value={network ?? NOT_SET}
          disabled={disabled || ceiling === undefined}
          placeholder="Loading the deployment ceiling…"
          onValueChange={(next) => {
            onChange(isTier(next) ? next : null);
          }}
          options={
            ceiling === undefined
              ? [{ value: NOT_SET, label: 'Not set' }]
              : networkOptions(ceiling, network)
          }
        />
      </Field>
    </EditorSection>
  );
}
