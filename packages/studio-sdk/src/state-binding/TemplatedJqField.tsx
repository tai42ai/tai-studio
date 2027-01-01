import type { TemplatedText } from '@tai42/api-client';
import type { ReactNode } from 'react';

import {
  TemplatedTextField,
  type TemplatedTextInlineProps,
} from '../components/templated-text-field';
import type { TemplatedTextCatalog } from './types';

export interface TemplatedJqFieldProps {
  readonly label: string;
  readonly description: string;
  readonly value: TemplatedText | null;
  readonly onChange: (value: TemplatedText | null) => void;
  readonly templatedTextTemplates: TemplatedTextCatalog;
  /** The server's refusal of the field's member, shown under it. */
  readonly error?: string | undefined;
  /** The jq editor of the inline source. */
  readonly renderJq: (inline: Omit<TemplatedTextInlineProps, 'hideLabel'>) => ReactNode;
}

/** One jq slot of a door: a jq typed in place, or a stored template that renders to one. */
export function TemplatedJqField({
  templatedTextTemplates: catalog,
  renderJq,
  ...field
}: TemplatedJqFieldProps): ReactNode {
  return (
    <TemplatedTextField
      {...field}
      templates={catalog.templates}
      templatesLoading={catalog.loading}
      templatesError={catalog.error}
      onTemplatesRetry={catalog.onRetry}
      storageAbsent={catalog.storageAbsent}
      storagePresenceLoading={catalog.storagePresenceLoading}
      renderInline={({ hideLabel, ...inline }) => (
        <div className={hideLabel ? 'tai-templated-inline--grouped' : undefined}>
          {renderJq(inline)}
        </div>
      )}
    />
  );
}
