/** The editor of one tool list of an MCP server (`include` or `exclude`): removable chips,
 *  each flagged when the server does not advertise its tool, plus an add row that picks an
 *  advertised tool and, where the host composes, stacks extensions onto it. */
import type { Extension } from '@tai42/api-client';
import {
  Badge,
  Button,
  CloseIcon,
  errorMessage,
  ErrorState,
  ExtensionPicker,
  ToolPicker,
  useFocusAfterRemove,
  useToolDisplayNames,
} from '@tai42/studio-sdk';
import type { ReactNode, Ref } from 'react';
import { useState } from 'react';

import { type ServerTools, unlistedNote } from './mcp-server-tools';
import { type McpToolList, unadvertisedNames, unadvertisedWarning } from './mcp-unadvertised-tools';

const MUTED_TEXT = {
  margin: 0,
  fontSize: 'var(--tai-text-sm)',
  color: 'var(--tai-color-text-muted)',
} as const;

/** What a list that also stacks extensions onto its tools works with. */
export interface ToolComposer {
  /** The extension catalog, with why it could not be read. */
  readonly extensions: readonly Extension[];
  readonly error: string | undefined;
  /** Whether `tool` carries `combo` already. */
  readonly holds: (tool: string, combo: readonly string[]) => boolean;
  /** Include `tool` and give it `combo`, its extensions in stacking order. */
  readonly onStack: (tool: string, combo: readonly string[]) => void;
}

/** Whether what the add row would add is there: the tool in the list and, with a combo,
 *  that combo on it. */
function isListed(
  tool: string,
  combo: readonly string[],
  values: readonly string[],
  composer: ToolComposer | undefined,
): boolean {
  const listed = values.includes(tool);
  if (composer === undefined || combo.length === 0) return listed;
  return listed && composer.holds(tool, combo);
}

/** One removable tool chip. */
function ToolChip({
  tool,
  unadvertised,
  onRemove,
  removeRef,
}: {
  readonly tool: string;
  readonly unadvertised: boolean;
  readonly removeRef: Ref<HTMLButtonElement>;
  readonly onRemove: () => void;
}): ReactNode {
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--tai-space-1)' }}>
      <Badge variant={unadvertised ? 'warning' : 'neutral'}>
        {unadvertised ? `${tool} (not advertised)` : tool}
      </Badge>
      <Button
        ref={removeRef}
        type="button"
        variant="secondary"
        aria-label={`Remove ${tool}`}
        onClick={onRemove}
        style={{ padding: '0 var(--tai-space-2)' }}
      >
        <CloseIcon />
      </Button>
    </span>
  );
}

/** The add row: select an advertised tool, optionally stack extensions (with a composer),
 *  and add it. Owns the in-progress tool/extension selection. */
function ToolAddRow({
  legend,
  values,
  serverTools,
  composer,
  idPrefix,
  onAdd,
}: {
  readonly legend: string;
  readonly values: readonly string[];
  readonly serverTools: ServerTools;
  readonly composer: ToolComposer | undefined;
  readonly idPrefix: string;
  readonly onAdd: (tool: string) => void;
}): ReactNode {
  const [base, setBase] = useState<string | null>(null);
  const [exts, setExts] = useState<readonly string[]>([]);
  // An advertised MCP tool may carry no overlay row yet, so the picker falls back to
  // the bare raw name; a mapped one shows its human display name.
  const displayNames = useToolDisplayNames();

  const chosen = base !== null && base !== '';
  const duplicate = chosen && isListed(base, exts, values, composer);

  const add = (): void => {
    if (!chosen || duplicate) return;
    if (composer !== undefined && exts.length > 0) composer.onStack(base, exts);
    else onAdd(base);
    setBase(null);
    setExts([]);
  };

  // A server still starting, or not loaded on the worker that answered, has no tools to read yet.
  if (serverTools.unlisted !== null) {
    return (
      <p
        style={MUTED_TEXT}
      >{`${unlistedNote(serverTools.unlisted)} Existing entries above stay editable.`}</p>
    );
  }
  // A server the status does not carry has no tools to read until it is saved.
  if (!serverTools.mounted) {
    return (
      <p style={MUTED_TEXT}>
        This server is not mounted yet, so its tools cannot be listed. Save it to pick from its
        tools. Existing entries above stay editable.
      </p>
    );
  }
  const query = serverTools.query;
  // A server that advertises no tool is a server state, not an exhausted list.
  if (query.data?.length === 0) {
    return (
      <p style={MUTED_TEXT}>
        This server advertises no tools. Existing entries above stay editable.
      </p>
    );
  }

  // A listed tool can still take an extension stack, so only a list without a composer
  // leaves its picks out.
  const excludeNames = composer === undefined ? values : undefined;

  return (
    <>
      <ToolPicker
        query={query}
        value={base}
        onChange={setBase}
        excludeNames={excludeNames}
        placeholder="Choose a tool…"
        aria-label={`${legend}: choose a tool`}
        idPrefix={`${idPrefix}-tool`}
        displayNames={displayNames}
        toolDescriptions={serverTools.descriptions}
        emptyNote="Every tool this server advertises is already in this list."
        errorNote={`This server's tools could not be read: ${errorMessage(query.error)}. Existing entries above stay editable.`}
      />
      {composer !== undefined ? (
        <>
          {composer.error !== undefined ? (
            <ErrorState message={composer.error} />
          ) : (
            <ExtensionPicker
              available={composer.extensions}
              value={[...exts]}
              onChange={setExts}
              disabled={!chosen}
              idPrefix={`${idPrefix}-extensions`}
            />
          )}
          <p style={MUTED_TEXT}>
            New entry:{' '}
            <span style={{ fontFamily: 'var(--tai-font-mono)' }}>
              {chosen ? [base, ...exts].join(' + ') : '—'}
            </span>
          </p>
        </>
      ) : null}
      <div>
        <Button type="button" variant="secondary" onClick={add} disabled={!chosen || duplicate}>
          Add to {legend.toLowerCase()}
        </Button>
        {duplicate ? (
          <span style={{ ...MUTED_TEXT, marginLeft: 'var(--tai-space-2)' }}>
            Already in the list.
          </span>
        ) : null}
      </div>
    </>
  );
}

/**
 * Editor for one tool list of an MCP server (`include` or `exclude`). Existing
 * names render as removable chips — even ones the server does not advertise, so the
 * operator is never locked out of removing their own config. Once the server's tools
 * are read, a chip whose tool the server does not advertise is flagged, and a warning
 * names every such tool and what saving it does on this `list`. The add row selects
 * an advertised tool; with a `composer` it also stacks extensions onto it.
 */
export function ToolListEditor({
  legend,
  description,
  values,
  serverTools,
  composer,
  list,
  idPrefix,
  onChange,
}: {
  readonly legend: string;
  readonly description: string;
  readonly values: readonly string[];
  readonly serverTools: ServerTools;
  readonly composer?: ToolComposer;
  readonly list: McpToolList;
  readonly idPrefix: string;
  readonly onChange: (next: string[]) => void;
}): ReactNode {
  const focus = useFocusAfterRemove(values.map((_, position) => position));
  const remove = (target: string): void => {
    onChange(values.filter((value) => value !== target));
  };
  const unadvertised =
    serverTools.advertised === undefined ? [] : unadvertisedNames(values, serverTools.advertised);

  return (
    <fieldset
      data-testid={idPrefix}
      style={{
        border: 'none',
        margin: 0,
        padding: 0,
        display: 'flex',
        flexDirection: 'column',
        gap: 'var(--tai-space-2)',
      }}
    >
      <legend style={{ padding: 0, fontSize: 'var(--tai-text-sm)', fontWeight: 600 }}>
        {legend}
      </legend>
      <p style={MUTED_TEXT}>{description}</p>

      {values.length > 0 ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--tai-space-2)' }}>
          {values.map((value, position) => (
            <ToolChip
              key={value}
              tool={value}
              unadvertised={unadvertised.includes(value)}
              onRemove={() => {
                focus.removed(position);
                remove(value);
              }}
              removeRef={focus.removeRef(position)}
            />
          ))}
        </div>
      ) : null}
      {unadvertised.length > 0 ? (
        <p role="alert" className="tai-field-error">
          {unadvertisedWarning(list, unadvertised)}
        </p>
      ) : null}

      <ToolAddRow
        legend={legend}
        values={values}
        serverTools={serverTools}
        composer={composer}
        idPrefix={idPrefix}
        onAdd={(tool) => {
          onChange([...values, tool]);
        }}
      />
    </fieldset>
  );
}
