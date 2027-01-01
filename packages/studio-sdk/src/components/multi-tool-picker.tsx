/**
 * `MultiToolPicker` — picks several tools: the chosen ones as removable chips, and the
 * single-select `ToolPicker` as the control that adds one. Only listed tools are offered;
 * where the session may not list tools the add control takes a typed name instead, and the
 * server refuses a name it does not serve.
 */
import type { ReactNode } from 'react';

import { useFocusAfterRemove } from '../hooks/useFocusAfterRemove';
import { CloseIcon } from './icons';
import { Button } from './primitives';
import { type ToolListQuery, ToolPicker } from './tool-picker';

export interface MultiToolPickerProps {
  readonly query: ToolListQuery;
  readonly tagsByTool?: Readonly<Record<string, readonly string[]>>;
  readonly displayNames?: Readonly<Record<string, string>>;
  readonly toolDescriptions?: Readonly<Record<string, string>>;
  readonly value: readonly string[];
  readonly onChange: (next: string[]) => void;
  readonly disabled?: boolean;
  readonly idPrefix: string;
  readonly addLabel?: string;
}

export function MultiToolPicker({
  query,
  tagsByTool,
  displayNames,
  toolDescriptions,
  value,
  onChange,
  disabled,
  idPrefix,
  addLabel = 'Add a tool',
}: MultiToolPickerProps): ReactNode {
  const focus = useFocusAfterRemove(value.map((_, position) => position));
  return (
    <div className="tai-stack-2" data-testid={idPrefix}>
      {value.length > 0 ? (
        <div className="tai-row">
          {value.map((name, position) => {
            // A chip shows the display name where one maps the tool, else the raw name in
            // monospace; the remove control is named by the raw name.
            const display = displayNames?.[name];
            const mapped = display !== undefined && display !== '' && display !== name;
            return (
              <span key={name} className="tai-chip tai-chip-static">
                <span className={mapped ? undefined : 'tai-mono'}>{mapped ? display : name}</span>
                <Button
                  ref={focus.removeRef(position)}
                  type="button"
                  aria-label={`Remove tool ${name}`}
                  disabled={disabled}
                  onClick={() => {
                    focus.removed(position);
                    onChange(value.filter((n) => n !== name));
                  }}
                >
                  <CloseIcon />
                </Button>
              </span>
            );
          })}
        </div>
      ) : null}
      <ToolPicker
        query={query}
        value={null}
        onChange={(name) => {
          if (!value.includes(name)) onChange([...value, name]);
        }}
        disabled={disabled}
        excludeNames={value}
        tagsByTool={tagsByTool}
        displayNames={displayNames}
        toolDescriptions={toolDescriptions}
        idPrefix={`${idPrefix}-add`}
        label={addLabel}
        placeholder="Add a tool…"
        emptyNote="No more tools to add. Tools come from installed plugins; hidden tools are not offered."
      />
    </div>
  );
}
