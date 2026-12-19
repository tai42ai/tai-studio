/** The three acts that pick files for the workspace. */
import { Button, useFocusReturnOnLeave } from '@tai42/studio-sdk';
import { type ChangeEvent, type CSSProperties, type ReactNode, useRef } from 'react';

import type { WorkspaceFiles } from './use-workspace-files';
import { placeContents, placeFile, placeFolder } from './workspace-path';

/** The file input's directory mode, an attribute React's types do not name. */
const PICKS_A_FOLDER = { webkitdirectory: '' };

/** No box of its own: the row it stands in lays the three buttons out. */
const rootStyle: CSSProperties = { display: 'contents' };

interface PickButtonProps {
  readonly label: string;
  readonly folder?: boolean;
  /** An upload runs: the pick is refused, and the button keeps the focus its dialog gives back. */
  readonly uploading: boolean;
  readonly disabled?: boolean;
  readonly describedBy?: string;
  readonly onPick: (files: readonly File[]) => void;
}

function PickButton({
  label,
  folder = false,
  uploading,
  disabled,
  describedBy,
  onPick,
}: PickButtonProps): ReactNode {
  const inputRef = useRef<HTMLInputElement>(null);
  const onChange = (event: ChangeEvent<HTMLInputElement>): void => {
    const files = Array.from(event.target.files ?? []);
    // Reset so that the same pick again fires `change` again.
    event.target.value = '';
    onPick(files);
  };
  return (
    <>
      <Button
        type="button"
        disabled={disabled}
        aria-disabled={uploading || undefined}
        aria-describedby={describedBy}
        onClick={() => {
          inputRef.current?.click();
        }}
      >
        {label}
      </Button>
      <input
        ref={inputRef}
        type="file"
        multiple
        {...(folder ? PICKS_A_FOLDER : {})}
        style={{ display: 'none' }}
        aria-hidden="true"
        tabIndex={-1}
        onChange={onChange}
      />
    </>
  );
}

export interface UploadActsProps {
  readonly files: WorkspaceFiles;
  /** Where the session's kind reads skills from; absent while that is not known. */
  readonly skillsPath: string | undefined;
  /** The id of the line that says what "Upload skills…" takes. */
  readonly skillsLineId: string;
}

export function UploadActs({ files, skillsPath, skillsLineId }: UploadActsProps): ReactNode {
  const { path, uploading, upload } = files;
  const root = useRef<HTMLSpanElement>(null);
  useFocusReturnOnLeave(root);
  return (
    <span ref={root} style={rootStyle}>
      <PickButton
        label="Upload files…"
        uploading={uploading}
        onPick={(picked) => {
          upload(picked, placeFile(path));
        }}
      />
      <PickButton
        label="Upload folder…"
        folder
        uploading={uploading}
        onPick={(picked) => {
          upload(picked, placeFolder(path));
        }}
      />
      <PickButton
        label="Upload skills…"
        folder
        uploading={uploading}
        disabled={skillsPath === undefined}
        describedBy={skillsPath === undefined ? undefined : skillsLineId}
        onPick={(picked) => {
          if (skillsPath !== undefined) upload(picked, placeContents(skillsPath), skillsPath);
        }}
      />
    </span>
  );
}
