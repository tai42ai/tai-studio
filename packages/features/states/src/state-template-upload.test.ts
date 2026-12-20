/**
 * The state-template upload: the exact install body PUT for each jq choice, the stored jq file
 * read back and kept on a replace with no jq chosen, and the 409 handling — a first upload's
 * clash comes back as a name clash saying whether the stored template has a jq file; a
 * confirmed replace's 409, a failed read and every other failure raise.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import { uploadStateTemplate } from './state-template-upload';

type Stub = ReturnType<typeof vi.fn>;

function api(putStateTemplate: Stub, getStateTemplate: Stub = vi.fn()): ApiClient {
  return { putStateTemplate, getStateTemplate } as unknown as ApiClient;
}

const document = { kind: 'state-template', name: 't', schema: {} };
const jq = 'def t_count: length;\n';

function storedWith(storedJq: string | null): Stub {
  return vi.fn().mockResolvedValue({ document, jq: storedJq });
}

describe('uploadStateTemplate — first upload', () => {
  it('PUTs the document alone when no jq file is chosen', async () => {
    const put = vi.fn().mockResolvedValue(document);
    await expect(uploadStateTemplate(api(put), 't', { document }, false)).resolves.toEqual({
      kind: 'installed',
      template: document,
    });
    expect(put).toHaveBeenCalledWith('t', { document }, false);
  });

  it('PUTs the document and the chosen jq file together', async () => {
    const put = vi.fn().mockResolvedValue(document);
    await uploadStateTemplate(api(put), 't', { document, jq }, false);
    expect(put).toHaveBeenCalledWith('t', { document, jq }, false);
  });

  it('answers a name clash saying the stored template has a jq file', async () => {
    const put = vi.fn().mockRejectedValue(new ApiError('template_exists', 409));
    const get = storedWith('def old: 1;');
    await expect(uploadStateTemplate(api(put, get), 't', { document }, false)).resolves.toEqual({
      kind: 'name-clash',
      storedJq: true,
    });
    expect(get).toHaveBeenCalledWith('t');
  });

  it('answers a name clash saying the stored template has no jq file', async () => {
    const put = vi.fn().mockRejectedValue(new ApiError('template_exists', 409));
    await expect(
      uploadStateTemplate(api(put, storedWith(null)), 't', { document, jq }, false),
    ).resolves.toEqual({ kind: 'name-clash', storedJq: false });
  });

  it('raises a failed read of the stored template on a name clash', async () => {
    const put = vi.fn().mockRejectedValue(new ApiError('template_exists', 409));
    const get = vi.fn().mockRejectedValue(new Error('store offline'));
    await expect(uploadStateTemplate(api(put, get), 't', { document }, false)).rejects.toThrow(
      "Could not read the stored template 't': store offline",
    );
  });

  it('raises a library-check refusal (422) with its message', async () => {
    const error = new ApiError('jq: undefined def t_missing/0', 422);
    const put = vi.fn().mockRejectedValue(error);
    await expect(uploadStateTemplate(api(put), 't', { document, jq }, false)).rejects.toBe(error);
  });
});

describe('uploadStateTemplate — confirmed replace', () => {
  it('PUTs the chosen jq file with replace on, reading nothing', async () => {
    const put = vi.fn().mockResolvedValue(document);
    const get = vi.fn();
    await uploadStateTemplate(api(put, get), 't', { document, jq }, true);
    expect(put).toHaveBeenCalledWith('t', { document, jq }, true);
    expect(get).not.toHaveBeenCalled();
  });

  it('keeps the stored jq file when none is chosen: reads it and sends it back', async () => {
    const put = vi.fn().mockResolvedValue(document);
    const get = storedWith('def kept: 1;');
    await uploadStateTemplate(api(put, get), 't', { document }, true);
    expect(get).toHaveBeenCalledWith('t');
    expect(put).toHaveBeenCalledWith('t', { document, jq: 'def kept: 1;' }, true);
  });

  it('sends no jq file when none is chosen and the stored template has none', async () => {
    const put = vi.fn().mockResolvedValue(document);
    await uploadStateTemplate(api(put, storedWith(null)), 't', { document }, true);
    expect(put).toHaveBeenCalledWith('t', { document, jq: null }, true);
  });

  it('sends the migration beside the document', async () => {
    const put = vi.fn().mockResolvedValue(document);
    const migration = { program: 'del(.draft)' };
    await uploadStateTemplate(api(put), 't', { document, jq, migration }, true);
    expect(put).toHaveBeenCalledWith('t', { document, jq, migration }, true);
  });

  it('removes the stored jq file when the removal is chosen (jq null)', async () => {
    const put = vi.fn().mockResolvedValue(document);
    const get = vi.fn();
    await uploadStateTemplate(api(put, get), 't', { document, jq: null }, true);
    expect(put).toHaveBeenCalledWith('t', { document, jq: null }, true);
    expect(get).not.toHaveBeenCalled();
  });

  it('raises a failed read of the stored jq file and sends nothing', async () => {
    const put = vi.fn();
    const get = vi.fn().mockRejectedValue(new ApiError('nope', 500));
    await expect(uploadStateTemplate(api(put, get), 't', { document }, true)).rejects.toThrow(
      "Could not read the stored template 't': nope",
    );
    expect(put).not.toHaveBeenCalled();
  });

  it("raises a confirmed replace's 409", async () => {
    const error = new ApiError('template_exists', 409);
    const put = vi.fn().mockRejectedValue(error);
    await expect(uploadStateTemplate(api(put), 't', { document, jq }, true)).rejects.toBe(error);
  });
});
