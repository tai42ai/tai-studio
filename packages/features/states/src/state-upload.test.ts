/**
 * Focused tests for the states upload hook: kind/name resolution off the parsed
 * document, the state vs state-template PUT shapes, a template's `.jq` file riding the
 * same selection, and the 409 handling — only a state-template clash opens the Replace
 * confirm; a state's 409 surfaces loudly.
 */
import { type ApiClient, ApiError } from '@tai42/api-client';
import { ApiProvider } from '@tai42/studio-sdk';
import { unheldLineEnds } from '@tai42/test-support';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createElement, type ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import { useStateUpload } from './state-upload';

function wrapper(client: Partial<ApiClient>) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return ({ children }: { children: ReactNode }): ReactNode =>
    createElement(
      QueryClientProvider,
      { client: queryClient },
      createElement(ApiProvider, { value: client as ApiClient }, children),
    );
}

/** A `.json` file whose text is the given document. */
function jsonFile(doc: unknown): File {
  return new File([JSON.stringify(doc)], 'upload.json', { type: 'application/json' });
}

/** A `.jq` file with the given text. */
function jqFile(text: string): File {
  return new File([text], 'upload.jq');
}

/** A synthetic file-input change carrying `files`. */
function fileEvent(...files: File[]): { target: { files: File[]; value: string } } {
  return { target: { files, value: '' } };
}

function setup(client: Partial<ApiClient>) {
  return { view: renderHook(() => useStateUpload(unheldLineEnds), { wrapper: wrapper(client) }) };
}

describe('useStateUpload — kind resolution', () => {
  it('PUTs a state document by its declaration shape', async () => {
    const putState = vi.fn().mockResolvedValue({ name: 'profile' });
    const { view } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state', name: 'profile', description: 'd' })) as never,
      );
    });
    expect(putState).toHaveBeenCalledWith('profile', expect.objectContaining({ name: 'profile' }));
    expect(view.result.current.uploadError).toBeNull();
  });

  it('PUTs a state-template document with the replace flag off', async () => {
    const putStateTemplate = vi.fn().mockResolvedValue({ name: 't' });
    const { view } = setup({ putStateTemplate });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state-template', name: 't' })) as never,
      );
    });
    expect(putStateTemplate).toHaveBeenCalledWith('t', expect.anything(), false);
  });

  it('PUTs a state-template document together with its .jq file', async () => {
    const putStateTemplate = vi.fn().mockResolvedValue({ name: 't' });
    const { view } = setup({ putStateTemplate });
    const document = { kind: 'state-template', name: 't' };
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile(document), jqFile('def t_n: 1;')) as never,
      );
    });
    expect(putStateTemplate).toHaveBeenCalledWith('t', { document, jq: 'def t_n: 1;' }, false);
  });

  it('refuses a .jq file with a state document, sending nothing', async () => {
    const putState = vi.fn();
    const { view } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state', name: 'p' }), jqFile('def p: 1;')) as never,
      );
    });
    expect(view.result.current.uploadError).toBe(
      'A .jq file goes with a state-template document, not a state.',
    );
    expect(putState).not.toHaveBeenCalled();
  });

  it('reports a loud error when the document has no name', async () => {
    const { view } = setup({});
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind: 'state' })) as never);
    });
    expect(view.result.current.uploadError).toMatch(/no `name`/);
  });

  it('reports a loud error when the document has no recognised kind', async () => {
    const { view } = setup({});
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ name: 'x' })) as never);
    });
    expect(view.result.current.uploadError).toMatch(/no `kind`/);
  });
});

describe('useStateUpload — the fields of a state document', () => {
  it('sends an absent field as its default', async () => {
    const putState = vi.fn().mockResolvedValue({ name: 'p' });
    const { view } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind: 'state', name: 'p' })) as never);
    });
    expect(putState).toHaveBeenCalledWith('p', {
      name: 'p',
      description: '',
      schema: {},
      subject_kinds: [],
      default_subject_kind: '',
      retention_days: null,
    });
  });

  it('sends every field as the file has it, whatever its type', async () => {
    const putState = vi.fn().mockResolvedValue({ name: 'p' });
    const { view } = setup({ putState });
    const fields = {
      name: 'p',
      description: 7,
      schema: null,
      subject_kinds: 'person',
      default_subject_kind: ['person'],
      retention_days: '30',
    };
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind: 'state', ...fields })) as never);
    });
    expect(putState).toHaveBeenCalledWith('p', fields);
  });

  it.each([true, false])('refuses a retention_days of %s, sending nothing', async (value) => {
    const putState = vi.fn();
    const { view } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state', name: 'p', retention_days: value })) as never,
      );
    });
    expect(view.result.current.uploadError).toBe(
      `\`retention_days\` must be a number of days or null, not ${String(value)}.`,
    );
    expect(putState).not.toHaveBeenCalled();
  });
});

describe('useStateUpload — a refused upload', () => {
  it.each([
    ['state', 'putState'],
    ['state-template', 'putStateTemplate'],
  ] as const)('surfaces the refusal of a %s upload inline', async (kind, door) => {
    const refusal = new ApiError('state store is down', 503);
    const invalidate = vi.spyOn(QueryClient.prototype, 'invalidateQueries');
    const { view } = setup({ [door]: vi.fn().mockRejectedValue(refusal) });
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind, name: 'p' })) as never);
    });
    expect(view.result.current.uploadError).toBe('state store is down');
    expect(invalidate).not.toHaveBeenCalled();
    invalidate.mockRestore();
  });
});

describe('useStateUpload — 409 handling', () => {
  it('opens a Replace confirm on a state-template 409', async () => {
    const putStateTemplate = vi.fn().mockRejectedValue(new ApiError('exists', 409));
    const getStateTemplate = vi.fn().mockResolvedValue({ document: {}, jq: 'def old: 1;' });
    const { view } = setup({ putStateTemplate, getStateTemplate });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state-template', name: 't' })) as never,
      );
    });
    expect(view.result.current.pendingReplace).toEqual({
      name: 't',
      document: { kind: 'state-template', name: 't' },
      jq: undefined,
      storedJq: true,
    });
    expect(view.result.current.uploadError).toBeNull();
  });

  it('surfaces a failed read of the stored template inline and opens no confirm', async () => {
    const putStateTemplate = vi.fn().mockRejectedValue(new ApiError('exists', 409));
    const getStateTemplate = vi.fn().mockRejectedValue(new Error('store offline'));
    const { view } = setup({ putStateTemplate, getStateTemplate });
    await act(async () => {
      await view.result.current.onFile(
        fileEvent(jsonFile({ kind: 'state-template', name: 't' })) as never,
      );
    });
    expect(view.result.current.pendingReplace).toBeNull();
    expect(view.result.current.uploadError).toBe(
      "Could not read the stored template 't': store offline",
    );
  });

  it('a confirmed replace sends the jq choice and clears the confirm', async () => {
    const putStateTemplate = vi
      .fn()
      .mockRejectedValueOnce(new ApiError('exists', 409))
      .mockResolvedValueOnce({ name: 't', version: 3, migrated: 2 });
    const getStateTemplate = vi.fn().mockResolvedValue({ document: {}, jq: 'def old: 1;' });
    const { view } = setup({ putStateTemplate, getStateTemplate });
    const document = { kind: 'state-template', name: 't' };
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile(document)) as never);
    });
    const pending = view.result.current.pendingReplace;
    if (pending === null) throw new Error('no pending replace');
    await act(async () => {
      await view.result.current.replaceTemplate(pending, null, { program: 'del(.draft)' });
    });
    expect(putStateTemplate).toHaveBeenLastCalledWith(
      't',
      { document, jq: null, migration: { program: 'del(.draft)' } },
      true,
    );
    expect(view.result.current.installed).toMatchObject({ version: 3, migrated: 2 });
    expect(view.result.current.pendingReplace).toBeNull();
  });

  it('surfaces a state 409 loudly (no replace flag for a declaration)', async () => {
    const putState = vi.fn().mockRejectedValue(new ApiError('narrowing over records', 409));
    const { view } = setup({ putState });
    await act(async () => {
      await view.result.current.onFile(fileEvent(jsonFile({ kind: 'state', name: 'p' })) as never);
    });
    expect(view.result.current.pendingReplace).toBeNull();
    await waitFor(() => {
      expect(view.result.current.uploadError).toMatch(/narrowing over records/);
    });
  });
});
