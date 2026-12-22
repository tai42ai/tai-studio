/**
 * The editor's *Instructions* section: a markdown editor — the source to write, and its
 * rendering to preview — over the agent file. A new agent's opens on the deployment's
 * default agent file, as `GET /api/agent-defaults` serves it.
 */
import { Field, Markdown, Tabs, Textarea } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { EditorSection } from './EditorSection';

export interface AgentInstructionsSectionProps {
  readonly instructions: string;
  readonly onChange: (instructions: string) => void;
  readonly error: string | undefined;
  readonly disabled: boolean;
}

export function AgentInstructionsSection({
  instructions,
  onChange,
  error,
  disabled,
}: AgentInstructionsSectionProps): ReactNode {
  return (
    <EditorSection id="agent-instructions" title="Instructions">
      <Tabs
        defaultValue="write"
        items={[
          {
            value: 'write',
            label: 'Write',
            content: (
              <Field label="Agent file" hideLabel error={error}>
                <Textarea
                  className="tai-mono"
                  rows={14}
                  value={instructions}
                  readOnly={disabled}
                  onChange={(event) => {
                    onChange(event.target.value);
                  }}
                />
              </Field>
            ),
          },
          {
            value: 'preview',
            label: 'Preview',
            content: <Markdown markdown={instructions} />,
          },
        ]}
      />
    </EditorSection>
  );
}
