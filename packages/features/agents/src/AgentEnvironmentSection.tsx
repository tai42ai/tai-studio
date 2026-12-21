/**
 * The editor's *Environment* section: the packages the session's build installs — apt,
 * pip and npm, each a list — and, for a kind whose capabilities allow it, the image that
 * replaces the kind's base image. A refusal naming the environment shows under them.
 */
import { Field, TagsInput, TextInput } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import type { AgentPackages } from './agent-draft';
import { EditorSection } from './EditorSection';

export interface AgentEnvironmentSectionProps {
  readonly packages: AgentPackages;
  readonly onPackagesChange: (packages: AgentPackages) => void;
  readonly image: string;
  readonly onImageChange: (image: string) => void;
  /** The kind allows a custom image, so the image field shows. */
  readonly customImage: boolean;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

const MANAGERS = [
  { key: 'apt', label: 'apt' },
  { key: 'pip', label: 'pip' },
  { key: 'npm', label: 'npm' },
] as const;

export function AgentEnvironmentSection({
  packages,
  onPackagesChange,
  image,
  onImageChange,
  customImage,
  error,
  disabled,
}: AgentEnvironmentSectionProps): ReactNode {
  return (
    <EditorSection id="agent-environment" title="Environment">
      <Field label="Environment" hideLabel group error={error}>
        <Field label="Packages" group>
          <div className="tai-stack">
            {MANAGERS.map(({ key, label }) => (
              <Field key={key} label={label}>
                <TagsInput
                  value={packages[key]}
                  itemNoun={`${label} package`}
                  disabled={disabled}
                  onChange={(next) => {
                    onPackagesChange({ ...packages, [key]: next });
                  }}
                />
              </Field>
            ))}
          </div>
        </Field>
        {customImage ? (
          <Field label="Image" description="Replaces the kind's base image">
            <TextInput
              className="tai-mono"
              value={image}
              disabled={disabled}
              onChange={(event) => {
                onImageChange(event.target.value);
              }}
            />
          </Field>
        ) : null}
      </Field>
    </EditorSection>
  );
}
