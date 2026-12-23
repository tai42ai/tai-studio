/** The upload queue: its order, its end, a retry, and what leaving the screen does to it. */
import { act } from '@testing-library/react';
import { beforeEach, describe, expect, it, type Mock, vi } from 'vitest';

import { renderWithProviders } from '../../test-utils';
import { useWorkspaceFiles, type WorkspaceFiles } from './use-workspace-files';
import { placeFile } from './workspace-path';

interface Put {
  readonly path: string;
  readonly signal: AbortSignal;
  readonly land: () => Promise<void>;
  readonly refuse: (text: string) => Promise<void>;
}

let puts: Put[];
let putSessionFile: Mock;

beforeEach(() => {
  puts = [];
  putSessionFile = vi.fn(
    (_id: string, path: string, _body: File, signal: AbortSignal) =>
      new Promise((resolve, reject) => {
        const settle = (end: () => void) =>
          act(async () => {
            end();
            await new Promise((done) => setTimeout(done, 0));
          });
        puts.push({
          path,
          signal,
          land: () =>
            settle(() => {
              resolve({ path, bytes: 1 });
            }),
          refuse: (text) =>
            settle(() => {
              reject(new Error(text));
            }),
        });
      }),
  );
});

function renderFiles() {
  const held: { files?: WorkspaceFiles } = {};
  function Probe() {
    held.files = useWorkspaceFiles('ses-1');
    return null;
  }
  const view = renderWithProviders(<Probe />, { client: { putSessionFile } });
  const files = (): WorkspaceFiles => {
    if (held.files === undefined) throw new Error('not rendered');
    return held.files;
  };
  const send = (names: string[], opens?: string) =>
    act(async () => {
      files().upload(
        names.map((name) => new File([name], name)),
        placeFile('docs'),
        opens,
      );
      await Promise.resolve();
    });
  const rows = () => files().uploads.map(({ shown, state }) => `${shown} ${state}`);
  const put = (index: number): Put => {
    const found = puts[index];
    if (found === undefined) throw new Error(`no put ${String(index)}`);
    return found;
  };
  return { ...view, files, send, rows, put };
}

describe('a pick', () => {
  it('is sent one file at a time, in its order', async () => {
    const { files, send, rows, put } = renderFiles();
    await send(['a', 'b']);
    expect(rows()).toEqual(['a uploading', 'b uploading']);
    expect(files().uploading).toBe(true);
    expect(puts.map(({ path }) => path)).toEqual(['docs/a']);
    await put(0).land();
    expect(rows()).toEqual(['a done', 'b uploading']);
    expect(puts.map(({ path }) => path)).toEqual(['docs/a', 'docs/b']);
    await put(1).land();
    expect(rows()).toEqual([]);
    expect(files().uploading).toBe(false);
  });

  it('goes on past a refusal, whose row alone stays', async () => {
    const { files, send, rows, put } = renderFiles();
    await send(['a', 'b']);
    await put(0).refuse('the file is too large');
    await put(1).land();
    expect(rows()).toEqual(['a failed']);
    expect(files().uploads[0]).toMatchObject({ error: 'the file is too large' });
    expect(files().uploading).toBe(false);
  });

  it('opens its directory once the last upload ends, and not before', async () => {
    const { files, send, put } = renderFiles();
    await send(['a', 'b'], 'skills');
    await put(0).land();
    expect(files().path).toBe('');
    await put(1).land();
    expect(files().path).toBe('skills');
  });

  it('of nothing keeps the list', async () => {
    const { send, rows, put } = renderFiles();
    await send(['a']);
    await put(0).refuse('refused');
    await send([]);
    expect(rows()).toEqual(['a failed']);
  });

  it('replaces the failed rows of the one before', async () => {
    const { send, rows, put } = renderFiles();
    await send(['a']);
    await put(0).refuse('refused');
    await send(['b']);
    expect(rows()).toEqual(['b uploading']);
  });

  it('whose placing raises sends nothing, and the error comes out', () => {
    const { files, rows } = renderFiles();
    const place = () => {
      throw new Error('no place');
    };
    expect(() => {
      files().upload([new File(['a'], 'a')], place);
    }).toThrow('no place');
    expect(rows()).toEqual([]);
    expect(putSessionFile).not.toHaveBeenCalled();
  });
});

describe('a retry', () => {
  it('sends the same file to the same path', async () => {
    const { files, send, rows, put } = renderFiles();
    await send(['a']);
    await put(0).refuse('refused');
    const [failed] = files().uploads;
    if (failed === undefined) throw new Error('no row');
    await act(async () => {
      files().retry(failed);
      await Promise.resolve();
    });
    expect(rows()).toEqual(['a uploading']);
    expect(putSessionFile.mock.calls[1]?.slice(0, 3)).toEqual(
      putSessionFile.mock.calls[0]?.slice(0, 3),
    );
    await put(1).land();
    expect(rows()).toEqual([]);
  });

  it('while others upload waits its turn', async () => {
    const { files, send, rows, put } = renderFiles();
    await send(['a', 'b']);
    await put(0).refuse('refused');
    const [failed] = files().uploads;
    if (failed === undefined) throw new Error('no row');
    act(() => {
      files().retry(failed);
    });
    expect(puts).toHaveLength(2);
    expect(rows()).toEqual(['a uploading', 'b uploading']);
    await put(1).land();
    expect(puts.map(({ path }) => path)).toEqual(['docs/a', 'docs/b', 'docs/a']);
  });
});

it('ends with the screen: the upload in flight is aborted and the rest is not sent', async () => {
  const { send, put, unmount } = renderFiles();
  await send(['a', 'b']);
  unmount();
  expect(put(0).signal.aborted).toBe(true);
  await put(0).refuse('aborted');
  expect(puts).toHaveLength(1);
});
