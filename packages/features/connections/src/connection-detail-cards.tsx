/**
 * Presentational pieces of the connection detail view: the read-only summary and the
 * sub-service toggle card. Both are stateless — the view owns the data and the acts.
 */
import type { ConnectionView } from '@tai42/api-client';
import { Button, Card, Checkbox, formatTimestamp } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { ConnectionWords } from './connection-words';
import { StateBadge } from './state-badge';

export interface SubServiceChoice {
  readonly id: string;
  readonly label: string;
}

function DetailRow({ label, children }: { label: string; children: ReactNode }): ReactNode {
  return (
    <div style={{ display: 'flex', gap: 'var(--tai-space-3)' }}>
      <dt style={{ minWidth: '10rem', color: 'var(--tai-color-text-muted)' }}>{label}</dt>
      <dd style={{ margin: 0 }}>{children}</dd>
    </div>
  );
}

/** The connection's read-only summary: its service, its state and the record's fields (no secret is present). */
export function ConnectionSummaryCard({
  connection,
  service,
  words,
  way,
  owned,
}: {
  readonly connection: ConnectionView;
  readonly service: string;
  /** The words of the connection's connector. */
  readonly words: ConnectionWords;
  /** The way's label, where the connector declares several. */
  readonly way: string | null;
  /** Whether the session owns the connection: its owner alone reads the vendor line. */
  readonly owned: boolean;
}): ReactNode {
  return (
    <>
      <h1 className="tai-page-title" style={{ margin: 0 }}>
        {service}
      </h1>
      <Card>
        <dl className="tai-stack tai-stack-2" style={{ margin: 0 }}>
          <DetailRow label="State">
            <StateBadge connection={connection} words={words} showVendorLine={owned} />
          </DetailRow>
          {way !== null ? <DetailRow label="Way">{way}</DetailRow> : null}
          <DetailRow label="Account">{connection.account_identity ?? '—'}</DetailRow>
          <DetailRow label="Granted scopes">
            {connection.granted_scopes.length > 0 ? connection.granted_scopes.join(', ') : '—'}
          </DetailRow>
          <DetailRow label="Created">{formatTimestamp(connection.created_at)}</DetailRow>
        </dl>
      </Card>
    </>
  );
}

/**
 * The sub-service toggles and their Save, or, where the save is not reached, each sub-service
 * as on or off over a line. Rendered only where the connector offers sub-services.
 */
export function SubServicesCard({
  choices,
  canSave,
  effectiveEnabled,
  busy,
  savePending,
  onToggle,
  onSave,
}: {
  readonly choices: readonly SubServiceChoice[];
  readonly canSave: boolean;
  readonly effectiveEnabled: ReadonlySet<string>;
  readonly busy: boolean;
  readonly savePending: boolean;
  readonly onToggle: (id: string, checked: boolean) => void;
  readonly onSave: () => void;
}): ReactNode {
  return (
    <Card>
      <fieldset style={{ border: 'none', margin: 0, padding: 0 }}>
        <legend style={{ fontSize: 'var(--tai-text-sm)', fontWeight: 600 }}>Sub-services</legend>
        {canSave ? (
          <div className="tai-stack tai-stack-2" style={{ marginTop: 'var(--tai-space-2)' }}>
            {choices.map((choice) => (
              <Checkbox
                key={choice.id}
                label={choice.label}
                checked={effectiveEnabled.has(choice.id)}
                disabled={busy}
                onCheckedChange={(checked) => {
                  onToggle(choice.id, checked);
                }}
              />
            ))}
          </div>
        ) : (
          <dl className="tai-stack tai-stack-2" style={{ margin: 'var(--tai-space-2) 0 0' }}>
            {choices.map((choice) => (
              <DetailRow key={choice.id} label={choice.label}>
                {effectiveEnabled.has(choice.id) ? 'On' : 'Off'}
              </DetailRow>
            ))}
          </dl>
        )}
      </fieldset>
      <div style={{ marginTop: 'var(--tai-space-3)' }}>
        {canSave ? (
          <Button
            variant="primary"
            disabled={busy}
            onClick={onSave}
            pending={savePending}
            pendingLabel="Saving"
          >
            Save sub-services
          </Button>
        ) : (
          <p role="status" className="tai-muted" style={{ margin: 0 }}>
            Saving sub-services is outside your access — they are shown read-only.
          </p>
        )}
      </div>
    </Card>
  );
}
