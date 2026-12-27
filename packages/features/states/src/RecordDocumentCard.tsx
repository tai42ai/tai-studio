/**
 * The document card: shows the subject's document (a `JsonTree`), offers Edit / Erase on an
 * existing record and Create on a missing one, each where the caller's grant reaches its route,
 * drives create/edit through {@link DocumentEditor}, and hosts the danger-confirm erase. A
 * caller who may not save reads a line in the place of Edit or Create. Loading and read errors
 * surface loudly in place.
 */
import { apiRoutes, type StateRecord, type StateSubjectRef } from '@tai42/api-client';
import {
  Button,
  Card,
  ConfirmDialog,
  EmptyState,
  errorMessage,
  ErrorState,
  JsonTree,
  OutsideAccessNote,
  Skeleton,
  useCanWrite,
} from '@tai42/studio-sdk';
import type { CSSProperties, ReactNode } from 'react';

import { DocumentEditor } from './DocumentEditor';
import { subjectIdentity } from './keys';
import type { StateRecordController } from './useStateRecord';

const RECORD_SAVE = apiRoutes.put_api_states_name_records_target_kind_target_name_kind_key;
const RECORD_ERASE = apiRoutes.delete_api_states_name_records_target_kind_target_name_kind_key;

const CREATE_INVITE =
  "Create a document — the form is seeded from the state's schema, so it validates before it is stored.";

function SavingOutside(): ReactNode {
  return (
    <OutsideAccessNote>
      Saving this record is outside your access — it is shown read-only.
    </OutsideAccessNote>
  );
}

interface SavedByCaller {
  readonly rec: StateRecordController;
  readonly canSave: boolean;
}

/** What is offered on a record that exists, while its editor is closed. */
function RecordActs({ rec, canSave }: SavedByCaller): ReactNode {
  const canErase = useCanWrite(RECORD_ERASE.path, RECORD_ERASE.method);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--tai-space-2)' }}>
      {canSave ? (
        <Button
          type="button"
          onClick={() => {
            rec.setEditor({ mode: 'edit' });
          }}
        >
          Edit
        </Button>
      ) : (
        <SavingOutside />
      )}
      {canErase ? (
        <Button
          type="button"
          variant="danger"
          onClick={() => {
            rec.setEraseOpen(true);
          }}
        >
          Erase
        </Button>
      ) : null}
    </div>
  );
}

/** The place of a record not stored yet. */
function MissingRecord({ rec, canSave }: SavedByCaller): ReactNode {
  return (
    <EmptyState
      title="No record for this subject yet"
      description={canSave ? CREATE_INVITE : undefined}
      action={
        canSave ? (
          <Button
            type="button"
            variant="primary"
            onClick={() => {
              rec.setEditor({ mode: 'create' });
            }}
          >
            Create
          </Button>
        ) : (
          <SavingOutside />
        )
      }
    />
  );
}

/** The subject `subject` is folded into, whose document `record` holds; `null` where it is its own. */
function foldedInto(subject: StateSubjectRef, record: StateRecord | null): StateSubjectRef | null {
  if (record === null) return null;
  const canonical = record.canonical_subject;
  return subjectIdentity(canonical) === subjectIdentity(subject) ? null : canonical;
}

interface FoldLineProps {
  readonly subject: StateSubjectRef;
  readonly record: StateRecord | null;
}

const foldLineStyle: CSSProperties = { margin: 0, color: 'var(--tai-color-text-muted)' };

/** Whose document a folded subject's page shows. */
function FoldedIntoLine({ subject, record }: FoldLineProps): ReactNode {
  const canonical = foldedInto(subject, record);
  if (canonical === null) return null;
  const here = `${subject.kind} ${subject.key}`;
  const owner = `${canonical.kind} ${canonical.key}`;
  return (
    <p style={foldLineStyle}>
      {`‘${here}’ is folded into ‘${owner}’: this is the document of ‘${owner}’.`}
    </p>
  );
}

/** How many subjects are folded into this one, on the page of the subject holding the document. */
function FoldedFromLine({ subject, record }: FoldLineProps): ReactNode {
  const count = record?.folded_from.length ?? 0;
  if (count === 0 || foldedInto(subject, record) !== null) return null;
  return (
    <p style={foldLineStyle}>
      Folded from {count} other {count === 1 ? 'subject' : 'subjects'}.
    </p>
  );
}

export interface RecordDocumentCardProps {
  readonly subject: StateSubjectRef;
  readonly rec: StateRecordController;
}

export function RecordDocumentCard({ subject, rec }: RecordDocumentCardProps): ReactNode {
  const { record, editor, recordQuery, detailQuery } = rec;
  const canSave = useCanWrite(RECORD_SAVE.path, RECORD_SAVE.method);
  return (
    <>
      <Card>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--tai-space-4)' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 'var(--tai-space-2)',
            }}
          >
            <h3 style={{ margin: 0, fontSize: 'var(--tai-text-md)' }}>Document</h3>
            {record !== null && editor.mode === 'closed' ? (
              <RecordActs rec={rec} canSave={canSave} />
            ) : null}
          </div>

          <FoldedIntoLine subject={subject} record={record} />

          {recordQuery.isPending || detailQuery.isPending ? (
            <Skeleton height={160} />
          ) : recordQuery.isLoadingError ? (
            <ErrorState
              message={errorMessage(recordQuery.error)}
              onRetry={() => void recordQuery.refetch()}
            />
          ) : editor.mode !== 'closed' ? (
            <DocumentEditor
              schema={rec.effectiveSchema}
              initial={editor.mode === 'edit' ? (record?.data ?? {}) : undefined}
              pending={rec.saveMutation.isPending}
              error={rec.saveMutation.error}
              onCancel={() => {
                // A closed editor keeps no verdict of its last save.
                rec.saveMutation.reset();
                rec.setEditor({ mode: 'closed' });
              }}
              onSubmitStart={() => {
                // A submit starts with no verdict of an earlier save.
                rec.saveMutation.reset();
              }}
              onSave={(data) => {
                rec.saveMutation.mutate(data);
              }}
            />
          ) : record === null ? (
            <MissingRecord rec={rec} canSave={canSave} />
          ) : (
            <>
              <JsonTree data={record.data} label="Record document" />
              <FoldedFromLine subject={subject} record={record} />
            </>
          )}
        </div>
      </Card>

      {rec.eraseOpen ? (
        <ConfirmDialog
          title="Erase record"
          confirmLabel="Erase"
          pendingLabel="Erasing"
          confirmVariant="danger"
          cancelDisabled={rec.eraseMutation.isPending}
          isPending={rec.eraseMutation.isPending}
          failure={{ error: rec.eraseMutation.error, scope: 'erase record' }}
          onConfirm={() => {
            rec.eraseMutation.mutate();
          }}
          onClose={() => {
            if (!rec.eraseMutation.isPending) rec.setEraseOpen(false);
          }}
        >
          <EraseConfirmText subject={subject} record={record} />
        </ConfirmDialog>
      ) : null}
    </>
  );
}

/**
 * What an erase really does. The platform resolves the subject to its canonical record first:
 * when this subject is folded into another, the erase deletes that canonical record, unlinks
 * every subject folded into it (this one included) and records its write row under the canonical
 * subject, so the text names the canonical record and says what this page then shows.
 */
function EraseConfirmText({
  subject,
  record,
}: {
  readonly subject: StateSubjectRef;
  readonly record: StateRecord | null;
}): ReactNode {
  const canonical = foldedInto(subject, record);
  const here = `${subject.kind} ${subject.key}`;
  if (canonical === null) {
    return (
      <>
        Erase record &lsquo;{here}&rsquo;? Its document is deleted for good, and any subjects folded
        into it stop pointing to it. The Writes table keeps its rows, plus one for this erase, but
        no copy of the document. This cannot be undone.
      </>
    );
  }
  const erased = `${canonical.kind} ${canonical.key}`;
  return (
    <>
      Erase record &lsquo;{erased}&rsquo;? &lsquo;{here}&rsquo; is folded into it, so the document
      shown here is its document. That document is deleted for good, and every subject folded into
      &lsquo;{erased}&rsquo; stops pointing to it, &lsquo;{here}&rsquo; included, which is left with
      no document. The erase is recorded in the Writes of &lsquo;{erased}&rsquo;, not here: this
      Writes table then shows only the writes made to &lsquo;{here}&rsquo; before its fold. This
      cannot be undone.
    </>
  );
}
