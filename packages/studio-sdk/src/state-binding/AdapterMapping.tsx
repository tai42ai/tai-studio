/**
 * The adapter mapping form for a NAMED update. It renders one row per declared
 * input key of the update jq; each row picks ONE of three value sources — a picked
 * field (from the run's output / input schema, when a schema is known), a hardcoded
 * literal, or a jq expression — and the whole form compiles into ONE adapter jq over
 * `{ output, input }` that constructs the update jq's declared input object. Each
 * row shows its own jq on demand, and the whole compiled adapter is shown on demand.
 *
 * A raw-jq escape hatch (`Write jq`) authors the adapter directly when the mapping needs
 * more than the row form expresses. An update that declares NO input needs no adapter, so
 * it shows the run-input passthrough and stores `null` (the escape hatch stays available).
 *
 * A declared key the platform sets itself (`platformInput`) gets no row: it shows read-only,
 * the compiled adapter leaves it out, and the `Write jq` box tells the operator to leave it out.
 * The rows stay fitted to the declared input, when it changes under the open form too: a
 * platform-set key is dropped, a mapped key without a row gets a default one, and a row whose
 * key the update does not declare says so and can be removed.
 *
 * The stored value always equals what the form shows (WYSIWYG): an accepted default is
 * emitted at once, so it is never left as the empty string the platform's save refuses.
 * The emitted adapter is a non-empty jq or `null`, never `''`.
 */
import { type ReactNode, useEffect, useState } from 'react';

import { Button } from '../components/primitives';
import { compileAdapter, defaultRowsForInput, type MappingRow, parseAdapter } from './adapter';
import { MappingRowEditor } from './adapter-mapping-row';
import { BindingJqField, type TemplateJqSuggestion } from './BindingJqField';
import type { BindingSourceSchemas } from './types';

/** A declared input key the platform sets itself, and what it sets it to. */
export interface PlatformSetInput {
  /** The declared input key: it gets no mapping row and stays out of the adapter. */
  readonly key: string;
  /** What the platform sets the key to, read after `set by the platform to`. */
  readonly setTo: string;
}

/**
 * The help for an adapter the operator writes by hand (raw jq or a stored template), where no
 * row form keeps the platform-set key out: the platform refuses a run whose adapter writes it.
 */
export function platformInputAdapterHelp(entry: PlatformSetInput): string {
  return `Leave ${entry.key} out of this adapter: the platform sets it to ${entry.setTo}, and a run whose adapter writes it is refused.`;
}

export interface AdapterMappingProps {
  /** The declared input keys of the update jq — one row each. Empty ⇒ raw jq only. */
  readonly declaredInput: readonly string[];
  /** Declared keys the platform sets: no row, left out of the adapter, shown read-only. */
  readonly platformInput?: readonly PlatformSetInput[];
  /** The current adapter jq (compiled or authored) stored on the update; `''` ⇒ none stored. */
  readonly value: string;
  /** Emits the adapter to store: a non-empty jq, or `null` for no adapter (never `''`). */
  readonly onChange: (adapterJq: string | null) => void;
  /** The output / input field paths a picker offers. */
  readonly sources?: BindingSourceSchemas;
  /** Template jq offered as `tjq_<callName>({…})` inserts in the jq escape hatch. */
  readonly suggestions?: readonly TemplateJqSuggestion[];
}

/**
 * Fit rows to the keys the form maps: a platform-set key is dropped, and a mapped key with
 * no row gets the default row. A row of an undeclared key is kept, for the person to remove.
 */
function fitRows(
  held: readonly MappingRow[],
  mapped: readonly string[],
  platformKeys: ReadonlySet<string>,
): MappingRow[] {
  const kept = held.filter((row) => !platformKeys.has(row.target.trim()));
  const present = new Set(kept.map((row) => row.target.trim()));
  return [...kept, ...defaultRowsForInput(mapped.filter((key) => !present.has(key)))];
}

const NO_PLATFORM_INPUT: readonly PlatformSetInput[] = [];

export function AdapterMapping({
  declaredInput,
  platformInput = NO_PLATFORM_INPUT,
  value,
  onChange,
  sources,
  suggestions,
}: AdapterMappingProps): ReactNode {
  const canMap = declaredInput.length > 0;
  const platformKeys = new Set(platformInput.map((entry) => entry.key));
  const mapped = declaredInput.filter((key) => !platformKeys.has(key));
  const parseStored = (jq: string): MappingRow[] | null => {
    const parsed = jq.trim() === '' ? null : parseAdapter(jq);
    return parsed === null ? null : fitRows(parsed, mapped, platformKeys);
  };
  // Rebuild the form from STORED data: a stored adapter that parses back to rows reopens
  // as the mapping form; anything else opens in the raw-jq escape hatch. With no declared
  // input the update needs no adapter, so it opens on the run-input passthrough (a
  // stored jq still reopens the escape hatch).
  const recovered = parseStored(value);
  const [chosenMode, setMode] = useState<'fields' | 'jq'>(() =>
    value.trim() === '' || (canMap && recovered !== null) ? 'fields' : 'jq',
  );
  // A stored adapter of an update that declares no input shows as the jq it is.
  const mode = !canMap && value.trim() !== '' ? 'jq' : chosenMode;
  const [heldRows, setRows] = useState<readonly MappingRow[]>(() => recovered ?? []);
  const rows = fitRows(heldRows, mapped, platformKeys);
  const compiled = compileAdapter(rows);
  // Set when a toggle to fields mode finds a jq the row form cannot represent: the
  // note explains why the view stayed on the raw jq (see `toFields`).
  const [unmappable, setUnmappable] = useState(false);

  const emit = (nextRows: readonly MappingRow[]): void => {
    // WYSIWYG: store exactly what the form shows. A compile failure has no valid adapter,
    // so emit `null` (no adapter) — never the empty string the platform's save refuses.
    const compiled = compileAdapter(nextRows);
    onChange(compiled.ok ? compiled.jq : null);
  };

  // WYSIWYG: the form shows a default — the compiled mapped rows when mappable, else the
  // run-input passthrough — or a stored adapter fitted to the mapped keys, so store what it
  // shows AT ONCE, on mount and when the mapped keys change. An operator who accepts the
  // shown default must not leave an empty adapter the platform's save-time compile check
  // refuses. A stored adapter the fit leaves whole is kept byte for byte.
  const mappedKey = [...mapped, '', ...platformKeys].join('\u0000');
  useEffect(() => {
    if (mode !== 'fields') return;
    if (value.trim() === '') {
      if (canMap) emit(rows);
      else onChange(null);
      return;
    }
    const stored = parseAdapter(value);
    const asStored = stored === null ? null : compileAdapter(stored);
    const whole = asStored?.ok === true && compiled.ok && asStored.jq === compiled.jq;
    if (compiled.ok && !whole) onChange(compiled.jq);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mappedKey]);

  // Toggle to the row form by re-deriving rows from the CURRENT stored jq, never from
  // the rows held since mount (those go stale while the user edits the raw jq, so
  // compiling them would silently overwrite the authored jq). A non-empty jq the row
  // form cannot represent keeps the raw view and surfaces a note instead of clobbering
  // it; a clean round-trip re-emits nothing, so an authored jq is preserved byte-for-byte.
  // With no declared input there is nothing to map — the toggle returns to the passthrough.
  const toFields = (): void => {
    if (!canMap) {
      setMode('fields');
      setUnmappable(false);
      onChange(null);
      return;
    }
    const parsed = parseStored(value);
    if (value.trim() !== '' && parsed === null) {
      setUnmappable(true);
      return;
    }
    const nextRows = parsed ?? defaultRowsForInput(mapped);
    setRows(nextRows);
    setMode('fields');
    setUnmappable(false);
    const compiled = compileAdapter(nextRows);
    if (compiled.ok && compiled.jq !== value) onChange(compiled.jq);
  };

  // The raw-jq edit path clears a stale unmappable note so a re-mapping attempt sees the
  // edited jq, and chooses the raw view, so inputs declared later never write the held rows
  // over the edit. It then forwards the edit — normalizing an empty/whitespace box to `null` (no
  // adapter) so the empty string is never stored.
  const onJqChange = (next: string): void => {
    if (unmappable) setUnmappable(false);
    setMode('jq');
    onChange(next.trim() === '' ? null : next);
  };

  const changeRows = (nextRows: readonly MappingRow[]): void => {
    setRows(nextRows);
    emit(nextRows);
  };

  const [showCompiled, setShowCompiled] = useState(false);

  // An adapter is refused empty ONLY when the update declares inputs to fill; a
  // no-declared-input update legitimately stores no adapter (the passthrough).
  const rawError =
    canMap && mode === 'jq' && value.trim() === ''
      ? 'Map the declared inputs or write an adapter jq — an empty adapter is refused.'
      : undefined;

  const onWriteJq = (): void => {
    // Seed the escape hatch with the compiled adapter so nothing is lost — only when
    // there are rows to compile; a no-declared-input update opens empty.
    if (canMap && value.trim() === '' && compiled.ok) onChange(compiled.jq);
    setMode('jq');
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-2)' }}>
      <AdapterModeToolbar
        canMap={canMap}
        mode={mode}
        onMapFields={toFields}
        onWriteJq={onWriteJq}
      />

      {unmappable ? (
        <p
          role="status"
          style={{
            margin: 0,
            color: 'var(--tai-color-text-muted)',
            fontSize: 'var(--tai-text-sm)',
          }}
        >
          This adapter jq cannot be shown as fields. Edit it here.
        </p>
      ) : null}

      {platformInput.map((entry) => (
        <p
          key={entry.key}
          data-testid={`adapter-platform-${entry.key}`}
          style={{
            margin: 0,
            color: 'var(--tai-color-text-muted)',
            fontSize: 'var(--tai-text-sm)',
          }}
        >
          <code>{entry.key}</code> — set by the platform to {entry.setTo}
        </p>
      ))}

      {mode === 'fields' ? (
        <MappingRowsBody
          canMap={canMap}
          rows={rows}
          declaredInput={declaredInput}
          sources={sources}
          suggestions={suggestions}
          compiled={compiled}
          showCompiled={showCompiled}
          onToggleCompiled={() => {
            setShowCompiled((open) => !open);
          }}
          onRowsChange={changeRows}
        />
      ) : (
        <BindingJqField
          label="Adapter"
          description={
            <>
              Maps the run&apos;s output into what this update expects as{' '}
              <code className="tai-mono">.input</code>.
              {platformInput.map((entry) => ` ${platformInputAdapterHelp(entry)}`)}
            </>
          }
          value={value}
          onChange={onJqChange}
          suggestions={suggestions}
          placeholder="{ total: .output.total }"
          error={rawError}
        />
      )}
    </div>
  );
}

/** The Map-fields / Write-jq mode switch. */
function AdapterModeToolbar({
  canMap,
  mode,
  onMapFields,
  onWriteJq,
}: {
  readonly canMap: boolean;
  readonly mode: 'fields' | 'jq';
  readonly onMapFields: () => void;
  readonly onWriteJq: () => void;
}): ReactNode {
  return (
    <div style={{ display: 'flex', gap: 'var(--tai-space-2)' }}>
      <Button
        type="button"
        variant={mode === 'fields' ? 'primary' : 'ghost'}
        aria-pressed={mode === 'fields'}
        onClick={onMapFields}
      >
        {canMap ? 'Map fields' : 'Use run input'}
      </Button>
      <Button
        type="button"
        variant={mode === 'jq' ? 'primary' : 'ghost'}
        aria-pressed={mode === 'jq'}
        onClick={onWriteJq}
      >
        Write jq
      </Button>
    </div>
  );
}

/**
 * The fields-mode body: one editor per declared-input row, the compile error, and the
 * on-demand compiled-adapter viewer. A no-declared-input update maps nothing and shows
 * the run-input passthrough note instead.
 */
function MappingRowsBody({
  canMap,
  rows,
  declaredInput,
  sources,
  suggestions,
  compiled,
  showCompiled,
  onToggleCompiled,
  onRowsChange,
}: {
  readonly canMap: boolean;
  readonly rows: readonly MappingRow[];
  readonly declaredInput: readonly string[];
  readonly sources?: BindingSourceSchemas;
  readonly suggestions?: readonly TemplateJqSuggestion[];
  readonly compiled: ReturnType<typeof compileAdapter>;
  readonly showCompiled: boolean;
  readonly onToggleCompiled: () => void;
  readonly onRowsChange: (rows: readonly MappingRow[]) => void;
}): ReactNode {
  if (!canMap) {
    return (
      <p
        role="status"
        style={{ margin: 0, color: 'var(--tai-color-text-muted)', fontSize: 'var(--tai-text-sm)' }}
      >
        This update runs with the run input as its input.
      </p>
    );
  }
  return (
    <>
      {rows.map((row, index) => (
        <MappingRowEditor
          key={row.target}
          row={row}
          sources={sources}
          suggestions={suggestions}
          onChange={(next) => {
            onRowsChange(rows.map((current, position) => (position === index ? next : current)));
          }}
          onRemove={
            declaredInput.includes(row.target.trim())
              ? undefined
              : () => {
                  onRowsChange(rows.filter((_, position) => position !== index));
                }
          }
        />
      ))}
      {!compiled.ok ? (
        <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
          {compiled.error}
        </p>
      ) : null}
      <div>
        <Button
          type="button"
          variant="ghost"
          aria-expanded={showCompiled}
          onClick={onToggleCompiled}
        >
          {showCompiled ? 'Hide adapter jq' : 'Show adapter jq'}
        </Button>
        {showCompiled ? (
          <pre
            data-testid="adapter-compiled-jq"
            style={{ margin: 0, fontFamily: 'var(--tai-font-mono)', whiteSpace: 'pre-wrap' }}
          >
            {compiled.ok ? compiled.jq : compiled.error}
          </pre>
        ) : null}
      </div>
    </>
  );
}
