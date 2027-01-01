/** The files of an upload: picked one by one or as a folder, the last pick in place of the one before. */
import type { VersionUploadBody } from '@tai42/api-client';
import { type ReactNode, useRef } from 'react';

import { Field } from '../field';
import { Button } from '../primitives';
import { publishedFilesLabel } from '../publication-words';
import { ScrollRegion } from '../scroll-region';

type UploadFiles = VersionUploadBody['files'];

const UPLOAD_HELP =
  'A folder is published by what it holds, with its paths; the address serves its index.html, or the one file, or lists the files.';

/** A picked file under its path in the picked folder, the folder's own name left out. */
function placed(file: File): UploadFiles[number] {
  const { webkitRelativePath: path } = file;
  return { path: path === '' ? file.name : path.slice(path.indexOf('/') + 1), content: file };
}

export interface UploadFieldProps {
  readonly files: UploadFiles;
  readonly onPick: (files: UploadFiles) => void;
}

export function UploadField({ files, onPick }: UploadFieldProps): ReactNode {
  const input = useRef<HTMLInputElement>(null);
  const pick = (folder: boolean): void => {
    input.current?.toggleAttribute('webkitdirectory', folder);
    input.current?.click();
  };
  const bytes = files.reduce((total, { content }) => total + content.size, 0);
  return (
    <Field label="Upload" description={UPLOAD_HELP} group>
      <div className="tai-stack tai-stack-2">
        <div className="tai-row" style={{ flexWrap: 'wrap' }}>
          <Button
            type="button"
            onClick={() => {
              pick(false);
            }}
          >
            Choose files
          </Button>
          <Button
            type="button"
            onClick={() => {
              pick(true);
            }}
          >
            Choose a folder
          </Button>
          <input
            ref={input}
            type="file"
            multiple
            style={{ display: 'none' }}
            aria-hidden="true"
            tabIndex={-1}
            onChange={(event) => {
              const picked = Array.from(event.target.files ?? [], placed);
              // Reset so that the same pick again fires `change` again.
              event.target.value = '';
              onPick(picked);
            }}
          />
        </div>
        <p role="status" style={{ margin: 0 }}>
          {files.length === 0 ? '' : publishedFilesLabel({ count: files.length, bytes })}
        </p>
        {files.length === 0 ? null : (
          <ScrollRegion label="Chosen files" axis="vertical" className="tai-holder-list">
            <ul>
              {files.map(({ path }) => (
                <li key={path} style={{ overflowWrap: 'anywhere' }}>
                  {path}
                </li>
              ))}
            </ul>
          </ScrollRegion>
        )}
      </div>
    </Field>
  );
}
