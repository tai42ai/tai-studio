/**
 * The "Add MCP server" dialog, an administrator's, in two steps: the server's address and
 * its look-up; then what the look-up found, the identifier, name and scopes it filled, and
 * the install. The look-up stores nothing, so the dialog may be left while it runs; the
 * install holds the dialog until its answer. A server that registers apps by itself closes
 * the dialog once the install's reload reached every worker; one that needs client
 * credentials is handed on once this Studio lists its connector. A reload that did not
 * reach every worker keeps the dialog open on its report.
 */
import type { ConnectorView, DiscoveredServer, MarketplaceInstallResult } from '@tai42/api-client';
import {
  Badge,
  Button,
  Dialog,
  errorMessage,
  Field,
  FleetOutcomeReport,
  Spinner,
  TextInput,
  WriteFailure,
} from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, type RefObject, useEffect, useRef } from 'react';

import { issuerHost } from './add-server-model';
import { ConnectorWait } from './connector-wait';
import { ConnectorRefusalNotice, readConnectorRefusal } from './notice';
import { reloadOutcome } from './reload-outcome';
import {
  type AddressStepModel,
  type DetailsStepModel,
  useAddServerDialog,
} from './use-add-server-dialog';
import type { ServerActEnds, ServerChange } from './use-server-act';

const ACT: ServerChange = 'add server';

const SUMMARY: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'minmax(0, max-content) minmax(0, 1fr)',
  columnGap: 'var(--tai-space-4)',
  rowGap: 'var(--tai-space-3)',
  margin: 0,
};

const SUMMARY_VALUE: CSSProperties = { margin: 0, minWidth: 0, overflowWrap: 'anywhere' };

/**
 * The first field of the step drawn, focused as one step gives way to the other. The
 * dialog itself focuses its first step: a field taking the focus before it would stand
 * for the opener the dialog returns the focus to.
 */
function useStepFocus(found: DiscoveredServer | null): RefObject<HTMLInputElement | null> {
  const fieldRef = useRef<HTMLInputElement>(null);
  const drawn = useRef(found);
  useEffect(() => {
    if (drawn.current === found) return;
    drawn.current = found;
    fieldRef.current?.focus();
  }, [found]);
  return fieldRef;
}

function AddressStep({
  step,
  fieldRef,
  onClose,
}: {
  readonly step: AddressStepModel;
  readonly fieldRef: RefObject<HTMLInputElement | null>;
  readonly onClose: () => void;
}): ReactNode {
  const storeOff = readConnectorRefusal(step.refusal);
  const refusal =
    step.refusal === null || storeOff !== null ? undefined : errorMessage(step.refusal);
  return (
    <form
      className="tai-stack"
      onSubmit={(event) => {
        event.preventDefault();
        step.submit();
      }}
    >
      <Field
        label="Server address"
        description="The URL of an MCP server that signs in with OAuth."
        error={step.fieldError ?? refusal}
      >
        <TextInput
          ref={fieldRef}
          value={step.address}
          onChange={(event) => {
            step.change(event.target.value);
          }}
          placeholder="https://mcp.example.com/mcp"
          inputMode="url"
          autoComplete="off"
          spellCheck={false}
          readOnly={step.pending}
        />
      </Field>
      {storeOff !== null ? <ConnectorRefusalNotice refusal={storeOff} /> : null}
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" aria-disabled={step.pending || undefined}>
          {step.pending ? <Spinner label="Looking up" /> : null}
          Look up
        </Button>
      </div>
    </form>
  );
}

function FoundSummary({
  found,
  disabled,
  onChange,
}: {
  readonly found: DiscoveredServer;
  readonly disabled: boolean;
  readonly onChange: () => void;
}): ReactNode {
  return (
    <dl style={SUMMARY}>
      <dt className="tai-muted">Address</dt>
      <dd style={SUMMARY_VALUE}>
        {found.url}{' '}
        <Button type="button" variant="ghost" onClick={onChange} disabled={disabled}>
          Change
        </Button>
      </dd>
      <dt className="tai-muted">Signs in at</dt>
      <dd style={SUMMARY_VALUE}>{issuerHost(found.issuer)}</dd>
      <dt className="tai-muted">App registration</dt>
      <dd style={SUMMARY_VALUE} className="tai-stack tai-stack-2">
        <span>
          {found.automatic_client ? (
            <Badge variant="success">Automatic</Badge>
          ) : (
            <Badge variant="warning">Needs client credentials</Badge>
          )}
        </span>
        {found.automatic_client ? null : (
          <span>
            This server does not register apps by itself. After you add it, set its client ID and
            secret.
          </span>
        )}
      </dd>
    </dl>
  );
}

function DetailsStep({
  step,
  found,
  fieldRef,
  onChangeAddress,
}: {
  readonly step: DetailsStepModel;
  readonly found: DiscoveredServer;
  readonly fieldRef: RefObject<HTMLInputElement | null>;
  readonly onChangeAddress: () => void;
}): ReactNode {
  const { draft, edit, errors, pending } = step;
  return (
    <form
      className="tai-stack"
      onSubmit={(event) => {
        event.preventDefault();
        step.submit();
      }}
    >
      <FoundSummary found={found} disabled={pending} onChange={onChangeAddress} />
      <Field
        label="Identifier"
        description="Used in tool names. Lowercase letters, digits and underscores, starting with a letter."
        error={errors.identifier ?? undefined}
      >
        <TextInput
          ref={fieldRef}
          value={draft.identifier}
          onChange={(event) => {
            edit({ identifier: event.target.value });
          }}
          autoComplete="off"
          spellCheck={false}
          readOnly={pending}
        />
      </Field>
      <Field label="Name" error={errors.name ?? undefined}>
        <TextInput
          value={draft.name}
          onChange={(event) => {
            edit({ name: event.target.value });
          }}
          autoComplete="off"
          readOnly={pending}
        />
      </Field>
      <Field label="Scopes" description="Leave empty to request what the server lists.">
        <TextInput
          value={draft.scopes}
          onChange={(event) => {
            edit({ scopes: event.target.value });
          }}
          autoComplete="off"
          spellCheck={false}
          readOnly={pending}
        />
      </Field>
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onChangeAddress} disabled={pending}>
          Back
        </Button>
        <Button type="submit" variant="primary" pending={pending} pendingLabel="Adding">
          Add
        </Button>
      </div>
      {step.refusal !== null ? <WriteFailure error={step.refusal} scope={ACT} /> : null}
    </form>
  );
}

/** The added server: its reload's report, then the wait for the connector that needs credentials. */
function AddedStep({
  receipt,
  name,
  automatic,
  onNeedsCredentials,
  onClose,
}: {
  readonly receipt: MarketplaceInstallResult;
  readonly name: string;
  readonly automatic: boolean;
  readonly onNeedsCredentials: (connector: ConnectorView) => void;
  readonly onClose: () => void;
}): ReactNode {
  const { reload } = receipt;
  const { summary, settled } = reloadOutcome(reload);
  let next: ReactNode = null;
  if (!settled) {
    next = (
      <div className="tai-dialog-actions">
        <Button type="button" onClick={onClose}>
          Close
        </Button>
      </div>
    );
  } else if (!automatic) {
    next = (
      <ConnectorWait
        name={name}
        connectorId={receipt.ref}
        converged
        onReady={onNeedsCredentials}
        onClose={onClose}
      />
    );
  }
  return (
    <div className="tai-stack">
      <FleetOutcomeReport summary={summary} recycle={reload.recycle} scope={ACT} />
      {next}
    </div>
  );
}

export function AddServerDialog({
  ends,
  onNeedsCredentials,
  onClose,
}: {
  /** How the add's ends are told. */
  readonly ends: ServerActEnds;
  /** The added server's connector, listed and waiting for its client credentials; it takes this dialog's place. */
  readonly onNeedsCredentials: (connector: ConnectorView) => void;
  /** The dialog is done: dismissed, or the server was added and needs nothing more. */
  readonly onClose: () => void;
}): ReactNode {
  const { found, address, details, changeAddress } = useAddServerDialog(ends, onClose);
  const fieldRef = useStepFocus(found);
  let step: ReactNode;
  if (found === null) {
    step = <AddressStep step={address} fieldRef={fieldRef} onClose={onClose} />;
  } else if (details.receipt === null) {
    step = (
      <DetailsStep
        step={details}
        found={found}
        fieldRef={fieldRef}
        onChangeAddress={changeAddress}
      />
    );
  } else {
    step = (
      <AddedStep
        receipt={details.receipt}
        name={details.draft.name.trim()}
        automatic={found.automatic_client}
        onNeedsCredentials={onNeedsCredentials}
        onClose={onClose}
      />
    );
  }
  return (
    <Dialog
      title="Add MCP server"
      open
      dismissable={!details.pending}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      {step}
    </Dialog>
  );
}
