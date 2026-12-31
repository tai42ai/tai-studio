/**
 * The media-upload string field: a drag-drop surface plus a paste fallback that
 * reads the chosen file client-side and emits the encoded string the schema
 * expects (a base64 body or a full `data:` URL). Every input path enforces the
 * effective byte cap and the declared MIME, rejecting an over-cap value or a
 * mismatched type LOUDLY — never silently truncated or accepted.
 */
import type { ReactNode } from 'react';
import { useContext, useEffect, useId, useRef, useState } from 'react';

import { Badge } from '../components/badge';
import { Field, type FieldControlProps, useFieldControl } from '../components/field';
import { XCircleIcon } from '../components/icons';
import { TextInput } from '../components/inputs';
import { Button } from '../components/primitives';
import { FormErrorWordsContext, MaxUploadBytesContext } from './context';
import { errorSentence, type FormError, type MediaErrorSource } from './error-words';
import type { MediaUpload } from './field-model';
import { useFormReadyHold } from './form-readiness';
import { decodedByteSize, effectiveMaxBytes } from './media';

/**
 * Add the upload error this module owns to the enclosing `Field`'s wiring.
 *
 * The upload error is raised by the input surfaces themselves rather than by the
 * schema, so `Field` cannot see it: without this the message was announced by
 * nothing and neither surface reported itself invalid. Used only where the
 * element is a bare `<input>`; the SDK's `TextInput` composes the field wiring
 * with the caller's own attributes itself, so the paste fallback states only the
 * error's id and lets it do the joining.
 */
function withUploadError(
  field: FieldControlProps,
  uploadErrorId: string | undefined,
): FieldControlProps {
  if (uploadErrorId === undefined) return field;
  const describedBy = field['aria-describedby'];
  return {
    ...field,
    'aria-describedby':
      describedBy === undefined ? uploadErrorId : `${describedBy} ${uploadErrorId}`,
    'aria-invalid': true,
  };
}

/**
 * The drag-drop surface + file input. Split out so its `useFieldControl` call
 * runs INSIDE the enclosing {@link Field}, wiring the input's id/aria to the
 * field label (a hook at {@link MediaField}'s top level would read the outer,
 * label-less context instead). It takes no file while its input is disabled, by the
 * input's own `disabled` or by a disabled fieldset around it.
 */
function UploadDropZone({
  accept,
  uploadErrorId,
  onFiles,
}: {
  accept: string | undefined;
  /** Set while an upload error stands, so the input points at it and reads invalid. */
  uploadErrorId: string | undefined;
  /** Every file dropped or chosen at once. */
  onFiles: (files: readonly File[]) => void;
}): ReactNode {
  const field = withUploadError(useFieldControl(), uploadErrorId);
  const input = useRef<HTMLInputElement>(null);
  const held = (): boolean => input.current?.matches(':disabled') === true;
  return (
    <div
      className="tai-card tai-stack tai-stack-2"
      // The dashed edge is the drop target's ONLY boundary, so it takes the
      // contrast-safe control border rather than the card's decorative one; the
      // card class still owns the ground, the radius and the padding.
      style={{ borderStyle: 'dashed', borderColor: 'var(--tai-color-control-border)' }}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = held() ? 'none' : 'copy';
      }}
      onDrop={(event) => {
        event.preventDefault();
        if (!held()) onFiles(Array.from(event.dataTransfer.files));
      }}
    >
      <input
        {...field}
        ref={input}
        type="file"
        accept={accept}
        // A percentage width gives the input no minimum of its own: a `<fieldset>` around the
        // field grows to its content's minimum, and the browser's own file input is wide.
        style={{ width: '100%' }}
        onChange={(event) => {
          onFiles(Array.from(event.target.files ?? []));
          // Reset so re-picking the same file fires `change` again.
          event.target.value = '';
        }}
      />
      <span className="tai-field-hint">Drag &amp; drop a file here, or choose one above.</span>
    </div>
  );
}

interface NewestRead {
  /** The name of the file being read; undefined while none is. */
  readonly reading: string | undefined;
  /** Runs `settle` once `work`, the read of the file `name`, ends, unless a later `start` or `drop`, or the field leaving, came first. */
  readonly start: <T>(
    name: string,
    work: Promise<T>,
    settle: { readonly done: (result: T) => void; readonly failed: (reason: unknown) => void },
  ) => void;
  /** Ends the read under way: what it brings changes nothing. */
  readonly drop: () => void;
}

/** The read of the newest chosen file. It holds the enclosing form not ready until it ends. */
function useNewestRead(): NewestRead {
  const newest = useRef(0);
  const [reading, setReading] = useState<string | undefined>(undefined);
  useFormReadyHold(reading === undefined);
  useEffect(
    () => () => {
      newest.current += 1;
    },
    [],
  );
  return {
    reading,
    start: (name, work, { done, failed }) => {
      const own = ++newest.current;
      const whenNewest =
        <A,>(settle: (outcome: A) => void) =>
        (outcome: A): void => {
          if (newest.current !== own) return;
          setReading(undefined);
          settle(outcome);
        };
      setReading(name);
      void work.then(whenNewest(done), whenNewest(failed));
    },
    drop: () => {
      newest.current += 1;
      setReading(undefined);
    },
  };
}

/**
 * A string field whose schema opts into a file upload. Reads the chosen file
 * client-side and emits the encoded string the schema expects (a base64 body or
 * a full `data:` URL) — bounded by a size cap and the declared MIME, both
 * rejected LOUDLY. A text fallback (paste a URL/base64) stays available.
 */
export function MediaField({
  heading,
  description,
  error,
  media,
  value,
  onChange,
}: {
  heading: string;
  description: string | undefined;
  error: string | undefined;
  media: MediaUpload;
  value: string;
  onChange: (value: string) => void;
}): ReactNode {
  const pasteId = useId();
  const uploadErrorId = useId();
  const errorWords = useContext(FormErrorWordsContext);
  const defaultMax = useContext(MaxUploadBytesContext);
  const maxBytes = effectiveMaxBytes(media.maxBytes, defaultMax);
  const [uploadError, setUploadError] = useState<FormError | undefined>(undefined);
  const [attached, setAttached] = useState<AttachedMedia | undefined>(undefined);

  const newestRead = useNewestRead();

  const accept = (files: readonly File[]): void => {
    if (files.length > 1) {
      newestRead.drop();
      setUploadError({ kind: 'one_file', values: { count: files.length } });
      return;
    }
    const [file] = files;
    if (file === undefined) return;
    setUploadError(undefined);
    newestRead.start(file.name, readMediaFile(file, media, maxBytes), {
      done: ({ value: encoded, previewUrl }) => {
        setUploadError(undefined);
        setAttached({ name: file.name, previewUrl, value: encoded });
        onChange(encoded);
      },
      failed: (reason) => {
        // Reject loudly; keep any previously accepted value untouched.
        setUploadError(
          reason instanceof MediaRefusal
            ? reason.refusal
            : {
                kind: 'file_unreadable',
                values: {
                  name: file.name,
                  reason: reason instanceof Error ? reason.message : String(reason),
                },
              },
        );
      },
    });
  };

  const clear = (): void => {
    newestRead.drop();
    setUploadError(undefined);
    setAttached(undefined);
    onChange('');
  };

  const { previewUrl, isImage, fileName } = mediaPreview(attached, value, media);

  return (
    <Field label={heading} description={description} error={error}>
      <UploadDropZone
        accept={media.mediaType}
        uploadErrorId={uploadError === undefined ? undefined : uploadErrorId}
        onFiles={accept}
      />

      <span role="status" className="tai-visually-hidden">
        {newestRead.reading === undefined ? null : `Reading ${newestRead.reading}…`}
      </span>
      <AttachedPreview
        reading={newestRead.reading}
        fileName={fileName}
        isImage={isImage}
        previewUrl={previewUrl}
        onClear={clear}
      />

      {uploadError !== undefined ? (
        <span id={uploadErrorId} role="alert" className="tai-field-error">
          <XCircleIcon />
          {errorSentence(errorWords, uploadError)}
        </span>
      ) : null}

      <MediaPasteInput
        pasteId={pasteId}
        value={value}
        mediaType={media.mediaType}
        maxBytes={maxBytes}
        uploadErrorId={uploadError === undefined ? undefined : uploadErrorId}
        onReject={setUploadError}
        onAccept={(next) => {
          newestRead.drop();
          setUploadError(undefined);
          setAttached(undefined);
          onChange(next);
        }}
      />
    </Field>
  );
}

/** The just-picked file, retained only while it still matches the current field value. */
interface AttachedMedia {
  name: string;
  previewUrl: string;
  value: string;
}

/**
 * The display derived from the attached file and the current value: the chip/preview
 * applies ONLY while the attachment still matches the value (an external reset or a
 * different record loading falls back to a value-derived display so a stale
 * filename/thumbnail can never linger); an existing data-url value reconstructs its
 * own preview.
 */
function mediaPreview(
  attached: AttachedMedia | undefined,
  value: string,
  media: MediaUpload,
): { previewUrl: string | undefined; isImage: boolean; fileName: string | undefined } {
  const activeAttached = attached?.value === value ? attached : undefined;
  const previewUrl =
    activeAttached?.previewUrl ??
    (media.encoding === 'data-url' && value.startsWith('data:') ? value : undefined);
  const isImage =
    media.mediaType?.startsWith('image/') === true || previewUrl?.startsWith('data:image') === true;
  const fileName = activeAttached?.name ?? (value !== '' ? 'Attached file' : undefined);
  return { previewUrl, isImage, fileName };
}

/**
 * The attached-file chip: an image thumbnail when previewable, else a filename badge, plus
 * Remove. A file being read stands here in place of the attached one, by its name.
 */
function AttachedPreview({
  reading,
  fileName,
  isImage,
  previewUrl,
  onClear,
}: {
  /** The name of the file being read. */
  reading: string | undefined;
  fileName: string | undefined;
  isImage: boolean;
  previewUrl: string | undefined;
  onClear: () => void;
}): ReactNode {
  const shownName = reading ?? fileName;
  if (shownName === undefined) return null;
  return (
    <div className="tai-row">
      {reading === undefined && isImage && previewUrl !== undefined ? (
        <img
          src={previewUrl}
          alt={shownName}
          // A thumbnail is per-instance geometry: it is capped to a fixed height and
          // can never exceed the width it is given.
          style={{
            maxWidth: '100%',
            maxHeight: '6rem',
            borderRadius: 'var(--tai-radius-md)',
            border: '1px solid var(--tai-color-control-border)',
          }}
        />
      ) : (
        <Badge>{shownName}</Badge>
      )}
      {reading === undefined ? null : (
        <span className="tai-muted" aria-hidden="true">
          Reading…
        </span>
      )}
      <Button type="button" variant="secondary" onClick={onClear}>
        Remove
      </Button>
    </div>
  );
}

/**
 * The paste fallback: a text input that enforces the SAME effective byte cap and
 * declared type the picker does, the cap measured on the pasted string's DECODED size,
 * the type read from a data URL that names one. An over-cap or mismatched paste is
 * rejected LOUDLY (`onReject`) and the field keeps its prior value; an accepted paste
 * clears any attachment and emits the new value (`onAccept`).
 */
function MediaPasteInput({
  pasteId,
  value,
  mediaType,
  maxBytes,
  uploadErrorId,
  onReject,
  onAccept,
}: {
  pasteId: string;
  value: string;
  mediaType: string | undefined;
  maxBytes: number;
  /** Set while an upload error stands, so the input points at it and reads invalid. */
  uploadErrorId: string | undefined;
  onReject: (refusal: FormError) => void;
  onAccept: (value: string) => void;
}): ReactNode {
  return (
    <label htmlFor={pasteId} className="tai-field">
      <span className="tai-field-hint">Or paste a value</span>
      <TextInput
        id={pasteId}
        type="text"
        // Only the upload error's id: `TextInput` joins it with the enclosing Field's
        // own description and error IDREFs rather than replacing them.
        aria-describedby={uploadErrorId}
        aria-invalid={uploadErrorId === undefined ? undefined : true}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          const size = decodedByteSize(next);
          if (size > maxBytes) {
            onReject({
              kind: 'max_bytes',
              values: { source: { from: 'paste' }, size, max: maxBytes },
            });
            return;
          }
          const mismatch = typeMismatch({ from: 'paste' }, namedDataUrlType(next), mediaType);
          if (mismatch !== undefined) {
            onReject(mismatch);
            return;
          }
          onAccept(next);
        }}
      />
    </label>
  );
}

/**
 * The MIME type a data URL names, or `''` for one that names none and for any other text.
 * The type counts once its `;` or `,` closes it, so a URL can be typed by hand.
 */
function namedDataUrlType(value: string): string {
  return /^data:([^;,]+)[;,]/i.exec(value)?.[1] ?? '';
}

/** The refusal of a value whose type `declared` does not take, or `undefined` when it does. */
function typeMismatch(
  source: MediaErrorSource,
  type: string,
  declared: string | undefined,
): FormError | undefined {
  if (declared === undefined || matchesMediaType(type, declared)) return undefined;
  return { kind: 'media_type', values: { source, type, accepted: declared } };
}

/** Compare a MIME type against a `contentMediaType` pattern (`image/*` etc.), either part of it a wildcard. */
function matchesMediaType(fileType: string, pattern: string): boolean {
  // An empty file type is genuinely unknown (jsdom / OS gaps) — the server still
  // validates, so we do not fabricate a mismatch here; only a KNOWN wrong type
  // is rejected.
  if (fileType === '') return true;
  const [patType, patSub] = pattern.toLowerCase().split('/');
  const [fileMain, fileSub] = fileType.toLowerCase().split('/');
  if (patType !== '*' && patType !== fileMain) return false;
  return patSub === '*' || patSub === fileSub;
}

/** The rejection of a chosen file, with what is wrong with it. */
class MediaRefusal extends Error {
  constructor(readonly refusal: FormError) {
    super(refusal.kind);
    this.name = 'MediaRefusal';
  }
}

/**
 * Validate a chosen file against the media contract and read it into the encoded
 * string the schema expects. Rejects an over-cap file or a MIME that does not
 * match `contentMediaType` — never truncates, never silently accepts.
 */
async function readMediaFile(
  file: File,
  media: MediaUpload,
  maxBytes: number,
): Promise<{ value: string; previewUrl: string }> {
  const source: MediaErrorSource = { from: 'file', name: file.name };
  if (file.size > maxBytes) {
    throw new MediaRefusal({
      kind: 'max_bytes',
      values: { source, size: file.size, max: maxBytes },
    });
  }
  const mismatch = typeMismatch(source, file.type, media.mediaType);
  if (mismatch !== undefined) throw new MediaRefusal(mismatch);
  const dataUrl = await readAsDataUrl(file);
  const comma = dataUrl.indexOf(',');
  if (comma < 0) {
    throw new MediaRefusal({ kind: 'file_not_encoded', values: { name: file.name } });
  }
  const body = dataUrl.slice(comma + 1);
  return { value: media.encoding === 'data-url' ? dataUrl : body, previewUrl: dataUrl };
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      // A successful read must yield the data-url string; anything else is a real
      // read anomaly and rejects loudly rather than emitting an empty value.
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new MediaRefusal({ kind: 'file_not_encoded', values: { name: file.name } }));
      }
    };
    reader.onerror = () => {
      reject(
        reader.error ??
          new MediaRefusal({
            kind: 'file_unreadable',
            values: { name: file.name, reason: undefined },
          }),
      );
    };
    reader.readAsDataURL(file);
  });
}
