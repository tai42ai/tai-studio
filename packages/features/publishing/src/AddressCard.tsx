/** Where a publication answers: its address with the owner's rename, and its custom domain. */
import { Button, CopyField, ExternalLinkButton, Field, TextInput } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { PageCard } from './PageCard';

export interface AddressCardProps {
  readonly name: string;
  readonly address: string;
  /** The domain the deployment publishes under. */
  readonly publishDomain: string;
  readonly domain: string;
  readonly onDomainChange: (domain: string) => void;
  /** The custom domain the last save stored; `null` where it stored none or nothing was saved. */
  readonly savedDomain: string | null;
  readonly error: string | undefined;
  readonly readOnly: boolean;
  /** The settings form an Enter in the field submits. */
  readonly formId: string;
  /** Absent where the caller may not rename. */
  readonly onRename: (() => void) | undefined;
}

export function AddressCard({
  name,
  address,
  publishDomain,
  domain,
  onDomainChange,
  savedDomain,
  error,
  readOnly,
  formId,
  onRename,
}: AddressCardProps): ReactNode {
  return (
    <PageCard title="Address">
      <CopyField value={address} idPrefix="publication-address" />
      <div className="tai-row">
        <ExternalLinkButton url={address}>Open</ExternalLinkButton>
        {onRename === undefined ? null : (
          <Button type="button" onClick={onRename}>
            Rename…
          </Button>
        )}
      </div>
      <Field
        label="Custom domain"
        description={`Point the domain at ${name}.${publishDomain} with a CNAME, or at the same addresses with A and AAAA records. It serves this publication as soon as its records point here.`}
        error={error}
      >
        <TextInput
          value={domain}
          readOnly={readOnly}
          form={formId}
          autoComplete="off"
          spellCheck={false}
          onChange={(event) => {
            onDomainChange(event.target.value);
          }}
        />
      </Field>
      {savedDomain === null ? null : (
        <p role="status" style={{ margin: 0 }}>
          {savedDomain} is this publication&apos;s custom domain.
        </p>
      )}
    </PageCard>
  );
}
