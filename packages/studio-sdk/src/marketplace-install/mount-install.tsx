/**
 * The install / update window: it asks the preview which version the server picks, then draws
 * a base prefix per route-carrying item of that version with the resulting absolute paths, loud
 * collision blocking, explicit acceptance of the routes served without authentication, and — on
 * install — the preview's missing env. A version with no route shows the plain confirm.
 * `MountInstallForm` renders it in place; `MountInstallDialog` renders it in a dialog.
 */
import type { MarketplaceInstallPreview, MarketplaceInstallResult } from '@tai42/api-client';
import type { ReactNode } from 'react';

import { Badge } from '../components/badge';
import { Checkbox } from '../components/checkbox';
import { Field } from '../components/field';
import { XCircleIcon } from '../components/icons';
import { TextInput } from '../components/inputs';
import { Skeleton } from '../components/primitives';
import { EnvVarFields } from './env-var-fields';
import { versionedRef } from './install-mount';
import { InstallFailure, type InstallLayout, InstallShell, storeOffNote } from './install-shell';
import type { RouteItem } from './route-items';
import { useInstallAction } from './use-install-action';
import { type MountInstallModel, useMountInstall } from './use-mount-install';

export interface MountInstallDialogProps {
  readonly refValue: string;
  /** The version to install; `null` lets the server pick. */
  readonly version: string | null;
  readonly verb: 'Install' | 'Update';
  /** The route-carrying items the listing describes. */
  readonly routeItems: readonly RouteItem[];
  /** On UPDATE, the installed row's stored `{item_name: base}`, as the page read it. */
  readonly storedMounts?: Record<string, string>;
  /** The listing's per-var "which item needs it" hint. */
  readonly envHints?: Record<string, string>;
  /** The version `envHints` describe: of another one they are left out. */
  readonly listedVersion?: string;
  /** After a 2xx install or update; the host closes the window. */
  readonly onDone: (result: MarketplaceInstallResult) => void;
  /** After a failed call, already rendered in place. */
  readonly onFailed?: (error: unknown) => void;
  /** The user closed or cancelled without a completed call. */
  readonly onDismiss: () => void;
}

/** The resolved routes for one item, from the live preview. */
function ItemRoutes({
  item,
  model,
}: {
  readonly item: string;
  readonly model: MountInstallModel;
}): ReactNode {
  if (model.preview === undefined) return model.isLoading ? <Skeleton height={48} /> : null;
  const resolved = model.preview.items.find((row) => row.item === item);
  if (resolved === undefined) return null;
  return (
    <ul style={{ margin: 0, paddingLeft: 'var(--tai-space-4)' }}>
      {resolved.routes.map((route) => (
        <li key={`${route.path}/${route.methods.join(',')}`}>
          <code className="tai-mono">{route.full_path}</code>{' '}
          <span className="tai-muted">{route.methods.join(', ')}</span>{' '}
          {route.public ? <Badge variant="warning">public</Badge> : null}
        </li>
      ))}
    </ul>
  );
}

/**
 * The loud collision block: each route that cannot mount, whose path it clashes with, and the
 * remap remedy.
 * `role="alert"` on the error ground, with its own headline — a collision is a
 * refusal the operator resolves, not a malfunction, so it never wears the generic
 * "something went wrong".
 */
function CollisionBlock({
  collisions,
}: {
  readonly collisions: MarketplaceInstallPreview['collisions'];
}): ReactNode {
  return (
    <div role="alert" className="tai-error-state tai-stack tai-stack-2">
      <strong className="tai-error-state-title">
        <XCircleIcon />
        Route collision
      </strong>
      <p style={{ margin: 0 }}>
        These routes cannot mount here. Remap the base above until none is listed.
      </p>
      <ul style={{ margin: 0, paddingLeft: 'var(--tai-space-4)' }}>
        {collisions.map((collision) => (
          <li key={`${collision.item}/${collision.full_path}/${collision.methods.join(',')}`}>
            <code className="tai-mono">{collision.full_path}</code>{' '}
            <span className="tai-muted">{collision.methods.join(', ')}</span> — clashes with{' '}
            <strong>{collision.conflict_owner}</strong>{' '}
            <code className="tai-mono">{collision.conflict_path}</code>
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * The public-route acceptance block: it names every route that will answer WITHOUT
 * authentication and gates submit on an explicit checkbox.
 */
function PublicAcceptance({
  rows,
  accepted,
  onAccept,
}: {
  readonly rows: MarketplaceInstallPreview['new_public_routes'];
  readonly accepted: boolean;
  readonly onAccept: (checked: boolean) => void;
}): ReactNode {
  return (
    <div role="alert" className="tai-warn-state tai-stack tai-stack-2">
      <strong className="tai-status-warn">Public routes</strong>
      <p style={{ margin: 0 }}>
        These routes are served WITHOUT API-key authentication — anyone who can reach the server can
        call them.
      </p>
      <ul style={{ margin: 0, paddingLeft: 'var(--tai-space-4)' }}>
        {rows.map((row) => (
          <li key={`${row.item}/${row.full_path}/${row.methods.join(',')}`}>
            <code className="tai-mono">{row.full_path}</code>{' '}
            <span className="tai-muted">{row.methods.join(', ')}</span>
          </li>
        ))}
      </ul>
      <Checkbox
        checked={accepted}
        onCheckedChange={onAccept}
        label="I accept these routes are served without authentication"
      />
    </div>
  );
}

/** What the act does to a version with no route and nothing to fill in. */
const PLAIN_WORDS = {
  package: {
    Install: 'The app will pip-install the package and reload.',
    Update: 'The app will pip-install the package and reload.',
  },
  // A descriptor plugin installs nothing but its manifest entry.
  descriptor: {
    Install: 'The app will register this plugin and reload.',
    Update: 'The app will re-fetch the descriptor and reload.',
  },
} as const;

/** What the window says beside the version, once it knows what the version carries. */
function openingWords(model: MountInstallModel, verb: 'Install' | 'Update'): string {
  if (model.fields.length > 0) {
    return 'Its routes mount under the bases below. Remap a base to move where a route answers.';
  }
  if (model.preview === undefined) return '';
  if (model.envToCollect.length > 0) {
    return 'This plugin needs these values to install. Leave a field blank if the deployment already provides it.';
  }
  return PLAIN_WORDS[model.preview.delivery][verb];
}

/** The body of the window: the version, the bases, the preview, and the env to collect. */
function MountInstallFields({
  model,
  refValue,
  version,
  verb,
  envHints,
  listedVersion,
}: {
  readonly model: MountInstallModel;
} & Pick<
  MountInstallDialogProps,
  'refValue' | 'version' | 'verb' | 'envHints' | 'listedVersion'
>): ReactNode {
  const { fields, preview, previewError } = model;
  return (
    <div className="tai-stack tai-stack-3">
      <p style={{ margin: 0 }}>
        {verb} {versionedRef(refValue, preview?.version ?? version)}? {openingWords(model, verb)}
      </p>
      {model.isLoading && preview === undefined && fields.length === 0 ? (
        <Skeleton height={48} />
      ) : null}
      {fields.map((field) => (
        <div key={field.name} className="tai-stack tai-stack-2">
          <Field label={`${field.name} base`}>
            <TextInput
              value={field.base}
              onChange={(event) => {
                model.setBase(field, event.currentTarget.value);
              }}
            />
          </Field>
          <ItemRoutes item={field.name} model={model} />
        </div>
      ))}
      {fields.length > 0 && previewError !== null && storeOffNote(previewError) === undefined ? (
        <p className="tai-muted" style={{ margin: 0 }}>
          The {verb.toLowerCase()} preview failed. Fix the error and edit a base to retry.
        </p>
      ) : null}
      {model.collisions.length > 0 ? <CollisionBlock collisions={model.collisions} /> : null}
      {model.requiresAccept ? (
        <PublicAcceptance
          rows={model.publicRows}
          accepted={model.accepted}
          onAccept={model.setAccepted}
        />
      ) : null}
      {model.envToCollect.length > 0 ? (
        <EnvVarFields
          requiredVars={model.envToCollect}
          values={model.envValues}
          secret={model.secretMap}
          requiredSecret={model.lockedSecret}
          hints={preview?.version === listedVersion ? envHints : undefined}
          onChangeValue={(name, value) => {
            model.setEnvValues((prev) => ({ ...prev, [name]: value }));
          }}
          onToggleSecret={(name, checked) => {
            model.setEnvSecretOverride((prev) => ({ ...prev, [name]: checked }));
          }}
        />
      ) : null}
    </div>
  );
}

/**
 * The window in the frame `layout` names. It previews on open and on every (debounced) base
 * edit, and blocks the submit until the preview of the bases as they stand is there, on a
 * collision and on an unaccepted public route; a failure renders inside and it stays open.
 */
function InstallWindow({
  layout,
  ...props
}: MountInstallDialogProps & { readonly layout: InstallLayout }): ReactNode {
  const { refValue, version, verb, envHints, listedVersion, onDone, onFailed, onDismiss } = props;
  const model = useMountInstall(props);
  const action = useInstallAction(refValue, verb);
  const failure = action.state.status === 'failed' ? action.state.error : null;
  const scope = verb.toLowerCase();
  return (
    <InstallShell
      layout={layout}
      title={`${verb} plugin`}
      submitLabel={verb}
      pendingLabel={verb === 'Install' ? 'Installing' : 'Updating'}
      isPending={action.state.status === 'pending'}
      error={failure}
      errorScope={scope}
      disabledNote={
        model.previewError !== null ? (
          <InstallFailure error={model.previewError} scope={`${scope} preview`} />
        ) : (
          storeOffNote(failure)
        )
      }
      submitDisabled={model.blocked}
      onSubmit={() => {
        action.run(model.extras()).then(onDone, (error: unknown) => {
          onFailed?.(error);
        });
      }}
      onDismiss={onDismiss}
    >
      <MountInstallFields
        model={model}
        refValue={refValue}
        version={version}
        verb={verb}
        envHints={envHints}
        listedVersion={listedVersion}
      />
    </InstallShell>
  );
}

/** The window in place, with its own Cancel and submit buttons. */
export function MountInstallForm(props: MountInstallDialogProps): ReactNode {
  return <InstallWindow layout="panel" {...props} />;
}

/** The window in a dialog. */
export function MountInstallDialog(props: MountInstallDialogProps): ReactNode {
  return <InstallWindow layout="dialog" {...props} />;
}
