/**
 * The runs filter bar's Preset field: the presets the caller may read, "Any preset" first.
 * It is disabled until they are read; where their first read fails it stays disabled under
 * the server's text, with Retry. A preset the list does not hold still shows by its name.
 */
import {
  Button,
  errorMessage,
  Field,
  presetsListKey,
  SearchableSelect,
  useApi,
  useFocusReturnOnLeave,
  useRegisterRefreshableRead,
} from '@tai42/studio-sdk';
import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useRef } from 'react';

import { PRESET_ANY } from './filterDraft';

/** Its own press takes it off the page: the keyboard focus stays with what held it. */
function RetryButton({ onClick }: { readonly onClick: () => void }): ReactNode {
  const root = useRef<HTMLButtonElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <Button type="button" ref={root} onClick={onClick}>
      Retry
    </Button>
  );
}

export interface PresetFilterFieldProps {
  readonly value: string;
  readonly onValueChange: (value: string) => void;
}

export function PresetFilterField({ value, onValueChange }: PresetFilterFieldProps): ReactNode {
  const api = useApi();
  const presets = useQuery({
    queryKey: presetsListKey,
    queryFn: ({ signal }) => api.listPresets(signal),
  });
  useRegisterRefreshableRead(presets);

  return (
    <>
      <Field
        label="Preset"
        description={presets.isLoadingError ? errorMessage(presets.error) : undefined}
        style={{ flex: '1 1 12rem' }}
      >
        <SearchableSelect
          value={value}
          disabled={presets.data === undefined}
          searchLabel="Search presets"
          onValueChange={onValueChange}
          options={[
            { value: PRESET_ANY, label: 'Any preset' },
            ...(presets.data ?? []).map(({ name }) => ({ value: name, label: name })),
          ]}
        />
      </Field>
      {presets.isLoadingError ? <RetryButton onClick={() => void presets.refetch()} /> : null}
    </>
  );
}
