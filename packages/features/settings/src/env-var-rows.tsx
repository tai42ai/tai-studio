/**
 * The shared env key/value row editor for the Environment tab and the profile
 * form: a headless {@link useEnvVarRows} hook owning the rows, and a presentational
 * {@link EnvVarRows} list. Being secret belongs to the row, so it follows the row through
 * a rename. The caller divergences — read-only, merge-vs-replace save, and the
 * deployment-lock predicate — are injected as props/callbacks; none is branched inside
 * this module.
 */
import {
  Badge,
  Button,
  Checkbox,
  RevealInput,
  TextInput,
  useFocusAfterRemove,
} from '@tai42/studio-sdk';
import { type CSSProperties, type ReactNode, type Ref, useId, useState } from 'react';

import { DeploymentRowNote, DeploymentSetBadge } from './deployment-lock';
import { type OwnedSecrets, SECRET_MARKS_ENV_VAR } from './settings-secrets';

/** One editable environment variable, with a stable id so React keys survive edits. */
export interface EnvVarRow {
  readonly id: string;
  readonly key: string;
  readonly value: string;
  /**
   * The key the row was seeded with from the env map, unchanged by later edits; `null`
   * for a row added in the editor.
   */
  readonly seededKey: string | null;
  /** The row is secret by the operator's mark, or came from a key whose setting is secret. */
  readonly secret: boolean;
}

/** The seed a row set is built from: an env map and the current user-marked keys. */
export interface EnvVarSeed {
  readonly env: Record<string, string>;
  readonly secretKeys: readonly string[];
}

/** The rows and their mutators — the headless half of the editor. */
export interface EnvVarRowsState {
  readonly rows: EnvVarRow[];
  readonly hasBlankKey: boolean;
  readonly hasDuplicateKey: boolean;
  readonly addRow: () => void;
  readonly setKey: (id: string, key: string) => void;
  readonly setValue: (id: string, value: string) => void;
  readonly removeRow: (id: string) => void;
  readonly setSecret: (id: string, secret: boolean) => void;
  /** Re-seed the rows and marks from fresh server state (adjust-state-on-prop-change). */
  readonly reseed: (seed: EnvVarSeed) => void;
}

/** What a row says of its variable, whatever its identity in the editor. */
type EnvVar = Pick<EnvVarRow, 'key' | 'value' | 'secret'>;

function varsFromSeed({ env, secretKeys }: EnvVarSeed): EnvVar[] {
  const marked = new Set(secretKeys);
  return Object.entries(env)
    .filter(([key]) => key !== SECRET_MARKS_ENV_VAR)
    .map(([key, value]) => ({ key, value, secret: marked.has(key) }));
}

/** The rows, and the number the next added row takes its id from: no id is given twice. */
interface NumberedRows {
  readonly rows: EnvVarRow[];
  readonly next: number;
}

function rowId(number: number): string {
  return `env-var-row-${String(number)}`;
}

/** The rows a seed gives, numbered from `first`. */
function rowsFromSeed(seed: EnvVarSeed, first: number): NumberedRows {
  const rows = varsFromSeed(seed).map((row, index) => ({
    ...row,
    id: rowId(first + index),
    seededKey: row.key,
  }));
  return { rows, next: first + rows.length };
}

/** The secret marks a save stores: a key a settings class owns takes none, its class decides. */
export function secretMarks(rows: readonly EnvVar[], ownedSecret: OwnedSecrets): string[] {
  return rows
    .filter((row) => row.secret && !ownedSecret.has(row.key))
    .map((row) => row.key)
    .sort();
}

/** What a save would store of the rows, as text: a draft is changed where it differs from its seed's. */
export function rowsSignature(rows: readonly EnvVar[], ownedSecret: OwnedSecrets): string {
  return JSON.stringify({
    rows: rows.map((row) => [row.key, row.value]),
    secrets: secretMarks(rows, ownedSecret),
  });
}

/** The {@link rowsSignature} of the rows a seed gives. */
export function seedSignature(seed: EnvVarSeed, ownedSecret: OwnedSecrets): string {
  return rowsSignature(varsFromSeed(seed), ownedSecret);
}

/**
 * Own the env rows. Each row takes an id of its own from a count kept beside the rows, so
 * renaming a variable never re-identifies its inputs; the marks var is managed through the
 * toggles and is never surfaced as a raw row.
 */
export function useEnvVarRows(seed: EnvVarSeed, ownedSecret: OwnedSecrets): EnvVarRowsState {
  const [{ rows }, setNumbered] = useState(() => rowsFromSeed(seed, 0));
  const setRows = (change: (current: EnvVarRow[]) => EnvVarRow[]): void => {
    setNumbered((current) => ({ ...current, rows: change(current.rows) }));
  };

  const keys = rows.map((row) => row.key);
  const hasBlankKey = keys.some((key) => key.trim().length === 0);
  const hasDuplicateKey = new Set(keys).size !== keys.length;

  return {
    rows,
    hasBlankKey,
    hasDuplicateKey,
    addRow: () => {
      setNumbered(({ rows: current, next }) => ({
        rows: [...current, { id: rowId(next), key: '', value: '', seededKey: null, secret: false }],
        next: next + 1,
      }));
    },
    setKey: (id, key) => {
      setRows((current) =>
        current.map((row) => {
          if (row.id !== id) return row;
          // Only the key a row was seeded with hands it its setting's secrecy: a name typed
          // through a secret setting's does not.
          const secretBySetting = row.key === row.seededKey && ownedSecret.get(row.key) === true;
          return { ...row, key, secret: row.secret || secretBySetting };
        }),
      );
    },
    setValue: (id, value) => {
      setRows((current) => current.map((row) => (row.id === id ? { ...row, value } : row)));
    },
    removeRow: (id) => {
      setRows((current) => current.filter((row) => row.id !== id));
    },
    setSecret: (id, secret) => {
      setRows((current) => current.map((row) => (row.id === id ? { ...row, secret } : row)));
    },
    reseed: (fresh) => {
      setNumbered(({ next }) => rowsFromSeed(fresh, next));
    },
  };
}

const listStyle: CSSProperties = {
  listStyle: 'none',
  margin: 0,
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  gap: 'var(--tai-space-3)',
};

const rowStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 'var(--tai-space-3)',
  flexWrap: 'wrap',
};

const keyInputStyle: CSSProperties = { flex: '1 1 30%', fontFamily: 'var(--tai-font-mono)' };
const valueCellStyle: CSSProperties = { flex: '1 1 45%', fontFamily: 'var(--tai-font-mono)' };

function nameLabel(key: string, index: number): string {
  return key.length > 0 ? `Name of variable ${key}` : `Name of new variable ${String(index + 1)}`;
}
function valueLabel(key: string, index: number): string {
  return key.length > 0 ? `Value of variable ${key}` : `Value of new variable ${String(index + 1)}`;
}
function removeLabel(key: string, index: number): string {
  return key.length > 0 ? `Remove variable ${key}` : `Remove new variable ${String(index + 1)}`;
}

export interface EnvVarRowsProps {
  readonly rows: readonly EnvVarRow[];
  /** Read-only editor: inputs disabled, no per-row toggle, no Remove. */
  readonly readOnly: boolean;
  /** DOM-id prefix for a secret cell's reveal control. */
  readonly secretIdPrefix: string;
  /** The owned keys: one shows its class-derived secret state in place of the toggle. */
  readonly ownedSecret: OwnedSecrets;
  /**
   * Whether the deployment's own environment sets a key. A row seeded with such a key is
   * locked (name and value not editable, a "Set by the deployment" badge with a note that
   * the stored value is not used) and keeps only its Remove. The lock follows the row's
   * seeded key alone: a row added in the editor is never locked, whatever name it is
   * given, and a save that sets a key the deployment sets is refused by the server.
   */
  readonly isDeploymentSet: (key: string) => boolean;
  readonly onKeyChange: (id: string, key: string) => void;
  readonly onValueChange: (id: string, value: string) => void;
  readonly onRemove: (id: string) => void;
  readonly onSecretChange: (id: string, secret: boolean) => void;
}

/**
 * One row: key input, masked-or-plain value input, owned badge or secret toggle, the
 * deployment lock badge and its note when the deployment sets the key, remove. The
 * lock badge and its note describe the row's locked inputs (`aria-describedby`).
 */
function EnvVarRowItem({
  row,
  index,
  readOnly,
  secretIdPrefix,
  secret,
  ownedAs,
  deploymentSet,
  onKeyChange,
  onValueChange,
  onRemove,
  onSecretChange,
  removeRef,
}: {
  readonly row: EnvVarRow;
  readonly index: number;
  readonly secret: boolean;
  /** The secrecy of the setting that owns the key; `undefined` where none does. */
  readonly ownedAs: boolean | undefined;
  readonly deploymentSet: boolean;
  readonly removeRef: Ref<HTMLButtonElement>;
} & Pick<
  EnvVarRowsProps,
  'readOnly' | 'secretIdPrefix' | 'onKeyChange' | 'onValueChange' | 'onRemove' | 'onSecretChange'
>): ReactNode {
  const locked = readOnly || deploymentSet;
  const lockId = useId();
  const badgeId = `${lockId}-deployment-lock`;
  const noteId = `${lockId}-deployment-note`;
  const describedBy = deploymentSet ? `${badgeId} ${noteId}` : undefined;
  return (
    <li style={rowStyle}>
      <TextInput
        aria-label={nameLabel(row.key, index)}
        value={row.key}
        placeholder="NAME"
        disabled={locked}
        aria-describedby={describedBy}
        autoComplete="off"
        spellCheck={false}
        style={keyInputStyle}
        onChange={(event) => {
          onKeyChange(row.id, event.target.value);
        }}
      />
      <div style={valueCellStyle}>
        {secret ? (
          <RevealInput
            idPrefix={`${secretIdPrefix}-${row.key}`}
            aria-label={valueLabel(row.key, index)}
            value={row.value}
            placeholder="value"
            readOnly={locked}
            aria-describedby={describedBy}
            onChange={(value) => {
              onValueChange(row.id, value);
            }}
          />
        ) : (
          <TextInput
            aria-label={valueLabel(row.key, index)}
            value={row.value}
            placeholder="value"
            disabled={locked}
            aria-describedby={describedBy}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              onValueChange(row.id, event.target.value);
            }}
          />
        )}
      </div>
      {ownedAs !== undefined ? (
        <Badge variant={ownedAs ? 'warning' : 'neutral'}>
          {ownedAs ? 'secret (owned)' : 'owned'}
        </Badge>
      ) : (
        <Checkbox
          label="Secret"
          checked={secret}
          disabled={readOnly || row.key.trim().length === 0}
          onCheckedChange={(next) => {
            onSecretChange(row.id, next);
          }}
        />
      )}
      {deploymentSet ? (
        <>
          <DeploymentSetBadge id={badgeId} />
          <DeploymentRowNote id={noteId} />
        </>
      ) : null}
      {readOnly ? null : (
        <Button
          ref={removeRef}
          type="button"
          variant="ghost"
          aria-label={removeLabel(row.key, index)}
          onClick={() => {
            onRemove(row.id);
          }}
        >
          Remove
        </Button>
      )}
    </li>
  );
}

/** The env key/value row list — presentational; every divergence arrives as a prop. */
export function EnvVarRows({
  rows,
  readOnly,
  secretIdPrefix,
  ownedSecret,
  isDeploymentSet,
  onKeyChange,
  onValueChange,
  onRemove,
  onSecretChange,
}: EnvVarRowsProps): ReactNode {
  const focus = useFocusAfterRemove(rows.map((_, position) => position));
  return (
    <ul style={listStyle}>
      {rows.map((row, index) => (
        <EnvVarRowItem
          key={row.id}
          row={row}
          index={index}
          readOnly={readOnly}
          secretIdPrefix={secretIdPrefix}
          secret={row.secret || ownedSecret.get(row.key) === true}
          ownedAs={ownedSecret.get(row.key)}
          deploymentSet={row.seededKey !== null && isDeploymentSet(row.seededKey)}
          onKeyChange={onKeyChange}
          onValueChange={onValueChange}
          onRemove={(id) => {
            focus.removed(index);
            onRemove(id);
          }}
          onSecretChange={onSecretChange}
          removeRef={focus.removeRef(index)}
        />
      ))}
    </ul>
  );
}
