/**
 * The agent editor's one form: its sections in order, then the footer — "Save
 * as v<n+1>" and "Cancel". While saving the button reads "Saving…", and Save waits until
 * the installed kinds are read. A refused save shows the server's text under the field it
 * names, or under the footer; a conflict adds "Reload". A refusal under a field scrolls its
 * control into view and focuses it. A form that is read only — a template the session does
 * not own — opens on a line saying so, has every control disabled, the instructions
 * read-only, and has no footer. The form holds a draft over the copy it opened on: while the
 * draft is unchanged the form follows that copy as it is read again, and once changed it
 * holds the draft until a save has landed — its re-read settled — or the page reopens it; a
 * form the page reopened opens with focus on Save. The form registers its unsaved edits with
 * the page's dirty guard, and a save that lands clears them before the page moves on. The
 * form sits in the editor's sectioned page, its section nav naming *Kind settings* only for
 * a kind that has settings.
 */
import type { AgentTemplate } from '@tai42/api-client';
import {
  Button,
  FormReadyScope,
  SectionedFormPage,
  useAppNavigate,
  useFollowCopy,
  useFormReadiness,
  useRegisterDirty,
  type WriteLineEnds,
} from '@tai42/studio-sdk';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { type AgentDraft, draftChanged } from './agent-draft';
import { useAgentKinds } from './agent-reads';
import type { SaveRefusal } from './agent-save-refusal';
import { AgentEditorSections, editorSections } from './AgentEditorSections';
import { kindSettingsSchema } from './AgentKindSettingsSection';
import { useAgentSave } from './useAgentSave';

export interface AgentEditorFormProps {
  /** The copy the form opens on, as the page reads it now. */
  readonly initial: AgentDraft;
  readonly isNew: boolean;
  /**
   * Why the session may only read the template, said above the form: every control disabled,
   * the instructions read-only, no footer. `null` where it may save.
   */
  readonly readOnlyLine: string | null;
  /** The newest version the template has; `0` for a new agent. */
  readonly newestVersion: number;
  /** The page reopened the form after the person dropped its draft; it opens with focus on Save. */
  readonly reopened?: boolean;
  /** The page's line of a save refused once the form is gone. */
  readonly lineEnds: WriteLineEnds;
  /** Called once a save landed; the save reads as in flight until what it returns settles. */
  readonly onSaved: (template: AgentTemplate) => void | Promise<void>;
  /** Reopen the form on the saved template as it now stands, after a conflict; a new agent has none. */
  readonly onReload?: () => void;
  /** The editor page's right rail. */
  readonly rail?: ReactNode;
}

function EditorFooter({
  saveRef,
  newestVersion,
  saving,
  canSave,
  held,
  refusal,
  onSave,
  onReload,
}: {
  readonly saveRef: RefObject<HTMLButtonElement | null>;
  readonly newestVersion: number;
  readonly saving: boolean;
  readonly canSave: boolean;
  /** A field of the form holds work its value does not carry yet. */
  readonly held: boolean;
  readonly refusal: SaveRefusal | null;
  readonly onSave: () => void;
  readonly onReload: (() => void) | undefined;
}): ReactNode {
  const navigate = useAppNavigate();
  const footerRefusal = refusal !== null && refusal.field === null ? refusal : null;
  return (
    <div className="tai-stack tai-stack-2">
      <div className="tai-row">
        <Button
          ref={saveRef}
          type="button"
          variant="primary"
          disabled={!canSave}
          aria-disabled={held}
          pending={saving}
          pendingLabel="Saving"
          onClick={onSave}
        >
          {`Save as v${String(newestVersion + 1)}`}
        </Button>
        <Button
          type="button"
          onClick={() => {
            navigate('agents', {});
          }}
        >
          Cancel
        </Button>
      </div>
      {footerRefusal === null ? null : (
        <div className="tai-row" role="alert">
          <span className="tai-field-error">{footerRefusal.message}</span>
          {footerRefusal.conflict && onReload !== undefined ? (
            <Button type="button" onClick={onReload}>
              Reload
            </Button>
          ) : null}
        </div>
      )}
    </div>
  );
}

export function AgentEditorForm({
  initial,
  isNew,
  readOnlyLine,
  newestVersion,
  reopened = false,
  lineEnds,
  onSaved,
  onReload,
  rail,
}: AgentEditorFormProps): ReactNode {
  const kinds = useAgentKinds();
  const [draft, setDraft] = useState(initial);
  // The draft the form compares against: what it opened on, then what it last saved.
  const [baseline, setBaseline] = useState(initial);
  useRegisterDirty(draftChanged(draft, baseline));

  const kind = kinds.data?.items.find((item) => item.name === draft.kind);
  const schema = kindSettingsSchema(kind);
  const save = useAgentSave({
    isNew,
    kind,
    lineEnds,
    onLanded: (saved, template) => {
      // Commit the clean state, its dirty registration included, before the page moves on.
      flushSync(() => {
        setBaseline(saved);
      });
      return onSaved(template);
    },
  });
  // While the draft is unchanged and no save is in flight, a newer copy becomes the draft.
  useFollowCopy(
    initial,
    () => draftChanged(draft, baseline) || save.isPending,
    (copy) => {
      setDraft(copy);
      setBaseline(copy);
    },
  );
  const { refusal } = save;
  const formRef = useRef<HTMLFormElement>(null);
  const saveRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (reopened) saveRef.current?.focus();
  }, [reopened]);
  useEffect(() => {
    if (refusal?.field == null) return;
    const control = formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (control == null) return;
    control.scrollIntoView({ block: 'center' });
    control.focus({ preventScroll: true });
  }, [refusal]);
  const readOnly = readOnlyLine !== null;
  const disabled = save.isPending || readOnly;
  // A kind setting holding work its value does not carry yet (an upload) holds the save.
  const readiness = useFormReadiness();
  const canSave = !disabled && draft.kind !== '' && save.ready;
  const saveDraft = (): void => {
    if (canSave && readiness.ready) save.save(draft);
  };
  const change = (patch: Partial<AgentDraft>): void => {
    setDraft((current) => ({ ...current, ...patch }));
  };

  return (
    <SectionedFormPage
      sections={editorSections(schema !== null)}
      navLabel="Agent sections"
      rail={rail}
    >
      <form
        ref={formRef}
        className="tai-stack"
        aria-label={isNew ? 'New agent' : `Agent ${initial.name}`}
        onSubmit={(event) => {
          event.preventDefault();
          saveDraft();
        }}
      >
        {readOnly ? (
          <p role="status" className="tai-muted" data-testid="agent-read-only">
            {readOnlyLine}
          </p>
        ) : null}
        <FormReadyScope value={readiness.hold}>
          <AgentEditorSections
            draft={draft}
            change={change}
            isNew={isNew}
            kind={kind}
            schema={schema}
            refusal={refusal}
            disabled={disabled}
          />
        </FormReadyScope>
        {readOnly ? null : (
          <EditorFooter
            saveRef={saveRef}
            newestVersion={newestVersion}
            saving={save.isPending}
            canSave={canSave}
            held={!readiness.ready}
            refusal={refusal}
            onSave={saveDraft}
            onReload={
              onReload === undefined
                ? undefined
                : () => {
                    save.reset();
                    onReload();
                  }
            }
          />
        )}
      </form>
    </SectionedFormPage>
  );
}
