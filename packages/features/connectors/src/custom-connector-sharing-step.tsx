/** The dialog's step of whom a new connector is made for: its maker, everyone, or people by name. */
import type { ShareAudience } from '@tai42/api-client';
import {
  Field,
  PrincipalPicker,
  RadioGroup,
  useEveryoneRefusal,
  usePrincipalsRead,
} from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

export const SHARING_LABEL = 'Who can use it';

const WHO = ['me', 'everyone', 'named'] as const;

export interface SharingDraft {
  readonly who: (typeof WHO)[number];
  readonly people: readonly string[];
}

export const PRIVATE: SharingDraft = { who: 'me', people: [] };

/** Whom the create shares it with; `null` for its maker alone. */
export function audienceOf({ who, people }: SharingDraft): ShareAudience | null {
  switch (who) {
    case 'me':
      return null;
    case 'everyone':
      return '*';
    case 'named':
      return [...people];
  }
}

/** Whether the choice is whole: people by name need a name. */
export function sharingChosen({ who, people }: SharingDraft): boolean {
  return who !== 'named' || people.length > 0;
}

function People({
  value,
  disabled,
  onChange,
}: {
  readonly value: readonly string[];
  readonly disabled: boolean;
  readonly onChange: (people: string[]) => void;
}): ReactNode {
  const principals = usePrincipalsRead();
  return (
    <Field label="People" group>
      <PrincipalPicker query={principals} value={value} onChange={onChange} disabled={disabled} />
    </Field>
  );
}

export function SharingStep({
  draft,
  error,
  disabled,
  onChange,
}: {
  readonly draft: SharingDraft;
  /** The server's refusal of the sharing. */
  readonly error: string | undefined;
  readonly disabled: boolean;
  readonly onChange: (draft: SharingDraft) => void;
}): ReactNode {
  const everyoneRefusal = useEveryoneRefusal();
  return (
    <Field group label={SHARING_LABEL} error={error}>
      <div className="tai-stack">
        <RadioGroup
          aria-label={SHARING_LABEL}
          value={draft.who}
          disabled={disabled}
          onValueChange={(value) => {
            onChange({ ...draft, who: WHO.find((who) => who === value) ?? 'me' });
          }}
          options={[
            { value: 'me', label: 'Only me' },
            { value: 'everyone', label: 'Everyone in this deployment', refusal: everyoneRefusal },
            { value: 'named', label: 'Named people' },
          ]}
        />
        {draft.who === 'named' ? (
          <People
            value={draft.people}
            disabled={disabled}
            onChange={(people) => {
              onChange({ ...draft, people });
            }}
          />
        ) : null}
      </div>
    </Field>
  );
}
