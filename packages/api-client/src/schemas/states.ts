/** State declaration, record, template and consumer response schemas. */
import { z } from 'zod';

import * as openapi from '../generated/openapi-schemas';
import * as served from '../generated/served-schemas';
import { stateTemplateDocument } from './served';

// The state response schemas — list rows and detail, attachments, per-subject records and
// subjects, stats and consumers. The served DOCUMENT schemas (`stateDeclaration`/
// `stateTemplateDocument` and the template sub-shapes) are re-exported from `./served`.

/** One addressed subject: the conversation-target scope plus the (kind, key) within it. */
export const stateSubject = openapi.stateSubject;
export type StateSubject = z.infer<typeof stateSubject>;

/** One absolute write-regime rule composed over the attachments: `{path, regime}`. */
export const stateRegime = served.stateRegimeRule;

/**
 * One row of `GET /api/states` — a served declaration with `updated_at` (the row's
 * last-write timestamp, ISO or `null`), whose the state is and whom it is shared with. The
 * list carries no record count; the `Records` column reads `getStateStats` lazily per row.
 */
export const stateListItem = openapi.stateView;
export type StateListItem = z.infer<typeof stateListItem>;
export const stateList = openapi.stateDeclarationList;

/**
 * One save whose subjects are held: by a failed save, by one awaiting its reply's outcome past the
 * deadline a scan waits, or behind an older save that did either. `save_id` names it, `held_by`
 * the save holding it (equal to `save_id` for a save that holds its subjects itself), `subjects`
 * the subjects it writes. A scan or a re-declare that read past it names it in its `held` list.
 */
export const heldPendingSave = openapi.heldPendingSave;
export type HeldPendingSave = z.infer<typeof heldPendingSave>;

/** One template attachment on a state's detail: where the fragment lands + its param/declaration values. */
export const stateAttachment = openapi.stateAttachmentView;
export type StateAttachment = z.infer<typeof stateAttachment>;

/**
 * One row of the attachments read (`GET /api/states/{name}/attachments`, and one alone under
 * its template): the attachment and, in `attached`, what of its template a binding reads
 * (`null` where no template stands under the name).
 */
export const stateAttachmentRow = openapi.stateAttachmentRow;
export type StateAttachmentRow = z.infer<typeof stateAttachmentRow>;
export const stateAttachmentList = openapi.stateAttachmentList;

/** `GET /api/states/{name}` — the list's row (with effective schema + regimes) plus attachments. */
// Built on the list's row: the spec publishes the served view's `schema` and
// `regimes` as open objects, the document types them.
export const stateDetail = stateListItem.extend({ attachments: z.array(stateAttachment) });
export type StateDetail = z.infer<typeof stateDetail>;

/**
 * `PUT /api/states/{name}` — a create or re-declare's answer: the stored declaration's fields
 * plus `held`, the held pending saves an accepted re-declare names (absent when none), the
 * `version` it was stored at, and `migrated`, how many records its migration rewrote (`null`
 * when it carried none). The answer carries no attachments; a caller that needs them reads
 * `getState`.
 */
export const stateDeclarationSaved = openapi.stateDeclarationPutResponse;
export type StateDeclarationSaved = z.infer<typeof stateDeclarationSaved>;

/**
 * `GET /api/states/{name}/migrations` — every migration applied to the state, newest first:
 * the versions it moved between, its jq `program`, the `records` it rewrote, and when, through
 * which `door` and by which `actor` it was applied. `template` and `path` name the attachment
 * whose attach, detach or template replace carried the program; a re-declare has neither.
 */
export const stateMigrationList = openapi.stateMigrationList;
export type StateMigration = z.infer<typeof stateMigrationList>[number];

/** What a narrowing 409's body names: the state whose stored schema the new one narrows. */
export const stateSchemaNarrowing = z.object({ state: z.string() });

/** What a failed migration's 409 body names: the state, the first record it failed on, and why. */
export const stateMigrationFailure = z.object({
  state: z.string(),
  subject: stateSubject,
  reason: z.string(),
});

/**
 * `GET /api/states/{name}/stats` — `records` (total documents), `per_field` (the count
 * of records carrying each base-schema property), `per_kind` (records per subject kind)
 * and `consumers` (the count of listable consumers). The Records tab shows `records`;
 * the states list reads it lazily for its Records column.
 */
export const stateStats = openapi.stateStats;
export type StateStats = z.infer<typeof stateStats>;

/**
 * One row of `GET /api/state-templates`. The template document, whose the template is and whom
 * it is shared with, plus the derived columns the Templates tab shows: `attached_to_own` and
 * `attached_to_others` (how many of the reader's states and of others' attach it),
 * `delete_refusal` (why the reader's delete of it is refused: it is not theirs, or it is attached;
 * else `null`) and `shipped_default` (a platform-shipped template). These are server-derived
 * columns; the document fields are verbatim.
 */
// Built on the template document: the spec publishes a served template's jq programs as open
// objects, the document types them.
export const stateTemplateListItem = stateTemplateDocument.extend(
  openapi.stateTemplateCatalogEntry.pick({
    owner: true,
    owner_display_name: true,
    enabled: true,
    transferred_by: true,
    transferred_at: true,
    visibility: true,
    shared_with: true,
    attached_to_own: true,
    attached_to_others: true,
    delete_refusal: true,
    shipped_default: true,
  }).shape,
);
export type StateTemplateListItem = z.infer<typeof stateTemplateListItem>;
export const stateTemplateList = z.array(stateTemplateListItem);

/**
 * `GET /api/state-templates/{name}` — one template in the shape the upload takes: the typed
 * template `document` and `jq`, the text of its jq file (`null` when it has none): as typed to
 * the template's owner, the rendered copy the library runs to everyone else.
 */
export const stateTemplateInstall = z.object({
  document: stateTemplateDocument,
  jq: openapi.stateTemplateInstall.shape.jq,
});
export type StateTemplateInstall = z.infer<typeof stateTemplateInstall>;

/**
 * `PUT /api/state-templates/{name}` — the stored template document, plus the `version` the
 * template was stored at and `migrated`, how many records its migration rewrote over every
 * state it is attached to (`null` when it carried none).
 */
export const stateTemplateSaved = openapi.stateTemplatePutResponse;
export type StateTemplateSaved = z.infer<typeof stateTemplateSaved>;

/** A read record: the state, its subject, the document + monotonic seq, and any fold. */
export const stateRecord = openapi.stateRecord;
export type StateRecord = z.infer<typeof stateRecord>;

/** The outcome of an `apply` (a delta batch): whether it applied + the resulting doc. */
export const applyResult = openapi.applyResult;
export type ApplyResult = z.infer<typeof applyResult>;

/**
 * `GET …/template-jq/{name}` — the evaluated template jq's `name`, its `purpose`, and
 * its `value` (the `input` jq's read). GET evaluates ONLY an `input`-purpose jq; a GET
 * on an `update`-purpose name is refused with 422, so the result's purpose is always
 * `input`.
 */
export const templateJqResult = openapi.templateJqResult;
export type TemplateJqResult = z.infer<typeof templateJqResult>;

/**
 * `POST …/template-jq/{name}` — the applied template jq's outcome. The jq lands an op
 * batch through the same `apply` chokepoint as a delta, so `applied`/`data`/`seq`/`skipped`
 * carry that outcome.
 */
export const templateJqApplyResult = openapi.templateJqApplyResult;
export type TemplateJqApplyResult = z.infer<typeof templateJqApplyResult>;

/**
 * One paged subject row: the addressed `subject` plus its record's last-write
 * `updated_at` — epoch seconds (the store's `extract(epoch FROM updated_at)`), served
 * raw (no `mode="json"` dump), and `NOT NULL` on every record, so a plain number.
 */
export const subjectRow = openapi.stateSubjectEntry;
export type SubjectRow = z.infer<typeof subjectRow>;

/**
 * `GET /api/states/{name}/subjects` — a keyset page of subject rows (optionally of one
 * `kind`): the matched `subjects` plus the `next_cursor` a "Load more" carries back
 * (`null` at the end).
 */
export const subjectPage = openapi.stateSubjectsPage;
export type SubjectPage = z.infer<typeof subjectPage>;

/**
 * `POST /api/states/{name}/records/search` — a keyset page of the subject rows whose
 * document contains the filters (a JSONB containment match). Each hit's `subject` opens
 * the record page; `next_cursor` pages the rest.
 */
export const recordSearchPage = openapi.stateSearchPage;
export type RecordSearchPage = z.infer<typeof recordSearchPage>;

/**
 * One way a candidate document does not fit a state's effective schema (mirrors
 * ValidationReason): the JSON `path` of the offending node (`$` for the document root)
 * and the validator's `message`. A document that fits has none.
 */
export const validationReason = openapi.validationReason;
export type ValidationReason = z.infer<typeof validationReason>;

/**
 * `POST /api/states/{name}/records/validate` — whether a candidate document `fits` the
 * state's effective schema, with every `reasons` entry it fails on (ordered by JSON
 * path). A misfit is a 200 whose body says `fits:false`; a non-object body or a broken
 * `$ref` is the route's 422.
 */
export const recordValidation = openapi.recordValidation;
export type RecordValidation = z.infer<typeof recordValidation>;

/**
 * One stored record that does not fit its state's current effective schema (mirrors
 * RecordCheckItem): the `subject` it belongs to, its last-write `updated_at` (epoch
 * seconds) and every `reasons` entry it fails on.
 */
export const recordCheckItem = openapi.recordCheckItem;
export type RecordCheckItem = z.infer<typeof recordCheckItem>;

/**
 * `GET /api/states/{name}/records/check` — one keyset page of the state's records checked
 * against its effective schema: `checked` (records read this page), `items` (the MISFITS
 * ONLY), `next_cursor` (the cursor the next page reads from, `null` at the end) and `held`
 * (the held saves, `heldPendingSave`, whose subjects the page skipped).
 */
export const recordCheckPage = openapi.recordCheckPage;
export type RecordCheckPage = z.infer<typeof recordCheckPage>;

/** A WriteEntry's origin completed by the platform chokepoint (mirrors CompletedOrigin). */
export const completedOrigin = openapi.completedOrigin;
export type CompletedOrigin = z.infer<typeof completedOrigin>;

/** One row of a subject's audit trail (mirrors WriteEntry). `paths` are absolute. */
export const writeEntry = openapi.writeEntry;
export type WriteEntry = z.infer<typeof writeEntry>;

/** `GET /api/states/{name}/records/.../writes` — a keyset page of the audit trail. */
export const writesPage = openapi.writesPage;
export type WritesPage = z.infer<typeof writesPage>;

/**
 * `GET /api/states/{name}/consumers` — every holder of the state, each a `referenceHolder`; the
 * holders of a kind the caller may not read are one count holder.
 */
export const stateConsumers = openapi.stateConsumerList;
export type StateConsumers = z.infer<typeof stateConsumers>;

/** `DELETE /api/states/{name}` — the removed state. */
export const stateDeleted = openapi.stateDeleteResult;

/** `PUT /api/states/{name}/attachments/{template}` — the template now attached to the state. */
export const stateAttached = openapi.attachAck;
export type StateAttached = z.infer<typeof stateAttached>;

/** `PATCH /api/states/{name}/attachments/{template}` — the attachment whose declarations were rewritten. */
export const stateAttachmentUpdated = openapi.attachUpdateAck;
export type StateAttachmentUpdated = z.infer<typeof stateAttachmentUpdated>;

/** `DELETE /api/states/{name}/attachments/{template}` — the template detached from the state. */
export const stateDetached = openapi.detachAck;
export type StateDetached = z.infer<typeof stateDetached>;

/**
 * `POST /api/states/{name}/records/.../fold` — the fold report: the `mode`, the
 * `{kind, key}` of the folded `from` and surviving `into` subjects, whether the fold
 * was `already` in place, how many records were `flattened` into the survivor, and
 * (a `merge` fold only) the survivor's newly-filled `merged_members`.
 */
export const stateFoldReport = openapi.foldReport;
export type StateFoldReport = z.infer<typeof stateFoldReport>;

/** `DELETE /api/state-templates/{name}` — the removed template document. */
export const stateTemplateDeleted = openapi.stateDeleteResult;

/** `DELETE /api/states/{name}/records/...` — the erased record marker. */
export const recordErased = openapi.eraseAck;

/**
 * `POST /api/state-retention/prune` — the retention sweep's per-state deleted counts
 * (`{}` when nothing expired); the UI sums the values for its total.
 */
export const stateRetentionPruned = openapi.pruneResult;
export type StateRetentionPruned = z.infer<typeof stateRetentionPruned>;

/**
 * A pending save's lifecycle: held until its turn's reply outcome (`awaiting_outcome`), held by a
 * parked turn (`parked`), records waiting, calls queued, a call running, or failed (held).
 */
export const pendingSaveStatus = openapi.statePendingSave.shape.status;
export type PendingSaveStatus = z.infer<typeof pendingSaveStatus>;

/**
 * One outstanding pending state save (`GET /api/state-pending-saves`): what it writes and calls,
 * never the record data or call arguments. `failed_phase` says which part failed.
 */
export const pendingSave = openapi.statePendingSave;
export type PendingSave = z.infer<typeof pendingSave>;

/**
 * A page of pending saves, newest first, with the totals of every `outstanding`, `failed`,
 * `awaiting_outcome` and `parked` save; `next_cursor` continues the page (`null` at the end).
 */
export const pendingSavesPage = openapi.statePendingSavesPage;
export type PendingSavesPage = z.infer<typeof pendingSavesPage>;

/**
 * `POST /api/state-pending-saves/{id}/retry` — the save's status after its records phase:
 * `applied` (it landed whole), `pending`/`calls`/`running` (queued again), or `failed` again
 * with its `last_error`.
 */
export const pendingSaveRetried = openapi.statePendingSaveRetried;
export type PendingSaveRetried = z.infer<typeof pendingSaveRetried>;

/** `DELETE /api/state-pending-saves/{id}` — the discarded save's id. */
export const pendingSaveDiscarded = openapi.statePendingSaveDiscarded;
