/**
 * What an upload door that takes templates shows of its last upload: the lines under the door, and
 * the Replace confirm a name clash waits on.
 */
import type { WriteLineEnds } from '@tai42/studio-sdk';
import type { ReactNode } from 'react';

import { TemplateSavedLine } from './MigrationSavedLine';
import { TemplateReplaceDialog } from './TemplateReplaceDialog';
import type { TemplateUpload } from './useTemplateUpload';

/** Why the upload failed, and what a template's migration rewrote. */
export function TemplateUploadLines({ upload }: { readonly upload: TemplateUpload }): ReactNode {
  return (
    <>
      {upload.uploadError !== null ? (
        <p role="alert" style={{ margin: 0, color: 'var(--tai-color-err-text)' }}>
          {upload.uploadError}
        </p>
      ) : null}
      <TemplateSavedLine saved={upload.installed} />
    </>
  );
}

export function UploadReplaceDialog({
  upload,
  writeEnds,
}: {
  readonly upload: TemplateUpload;
  /** The page's write line, told of a refusal once the confirm is gone. */
  readonly writeEnds: WriteLineEnds;
}): ReactNode {
  const { pendingReplace } = upload;
  if (pendingReplace === null) return null;
  return (
    <TemplateReplaceDialog
      pending={pendingReplace}
      onClose={() => {
        upload.setPendingReplace(null);
      }}
      onReplace={(jq, migration) => upload.replaceTemplate(pendingReplace, jq, migration)}
      writeEnds={writeEnds}
    />
  );
}
