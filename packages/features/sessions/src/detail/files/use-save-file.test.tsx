import { ApiError } from '@tai42/api-client';
import { beforeEach, expect, it, vi } from 'vitest';

import { renderWithProviders } from '../../test-utils';
import { useSaveFile } from './use-save-file';

const downloadBlob = vi.hoisted(() => vi.fn());
vi.mock('@tai42/studio-sdk', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tai42/studio-sdk')>()),
  downloadBlob,
}));

beforeEach(() => {
  downloadBlob.mockReset();
});

function saver(getSessionFile: () => Promise<Blob>) {
  let save: (path: string) => Promise<void> = () => Promise.reject(new Error('not rendered'));
  function Probe() {
    save = useSaveFile('ses-1');
    return null;
  }
  const read = vi.fn(getSessionFile);
  renderWithProviders(<Probe />, { client: { getSessionFile: read } });
  return { save, read };
}

it('saves the bytes under the file’s own name', async () => {
  const blob = new Blob(['a']);
  const { save, read } = saver(() => Promise.resolve(blob));
  await save('.results/w-1.txt');
  expect(read).toHaveBeenCalledWith('ses-1', '.results/w-1.txt');
  expect(downloadBlob).toHaveBeenCalledWith(blob, 'w-1.txt');
});

it('raises a refusal and saves nothing', async () => {
  const { save } = saver(() => Promise.reject(new ApiError('a.md is not in the workspace', 404)));
  await expect(save('a.md')).rejects.toThrow('a.md is not in the workspace');
  expect(downloadBlob).not.toHaveBeenCalled();
});

it('raises what the saving itself raises', async () => {
  downloadBlob.mockImplementation(() => {
    throw new Error('no object URL');
  });
  const { save } = saver(() => Promise.resolve(new Blob(['a'])));
  await expect(save('a.md')).rejects.toThrow('no object URL');
});
