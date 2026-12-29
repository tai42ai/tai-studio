/** The dialog's Type step: a card per registered type, one this deployment does not offer saying why. */
import type { ConnectorTypeView } from '@tai42/api-client';
import { RadioGroup } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

/** The type a new connector starts as: the first this deployment offers. */
export function firstOffered(types: readonly ConnectorTypeView[]): ConnectorTypeView | null {
  return types.find((type) => type.unavailable_reason === null) ?? null;
}

export function TypeStep({
  types,
  value,
  onChange = null,
}: {
  readonly types: readonly ConnectorTypeView[];
  /** The chosen type's id; empty for none. */
  readonly value: string;
  /** `null` shows the choice, already made. */
  readonly onChange?: ((type: ConnectorTypeView) => void) | null;
}): ReactNode {
  return (
    <RadioGroup
      label="Type"
      value={value}
      disabled={onChange === null}
      onValueChange={(id) => {
        const type = types.find((each) => each.id === id);
        if (type !== undefined) onChange?.(type);
      }}
      options={types.map((type) => ({
        value: type.id,
        label: type.label,
        disabled: type.unavailable_reason !== null,
        description: (
          <>
            {type.description}
            {type.unavailable_reason !== null ? <div>{type.unavailable_reason}</div> : null}
          </>
        ),
      }))}
    />
  );
}
