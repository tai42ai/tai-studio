import type { ApiClient } from '@tai42/api-client';
import { describe, expect, it, vi } from 'vitest';

import { storageInfoKey, templateNamesKey } from '../query-keys';
import { templatedTextCatalog, templatedTextReads } from './templated-text-catalog';

function stubApi() {
  const getStorageInfo = vi.fn().mockResolvedValue({ present: true });
  const listTemplates = vi.fn().mockResolvedValue(['t1']);
  const api = { getStorageInfo, listTemplates } as unknown as ApiClient;
  return { api, getStorageInfo, listTemplates };
}

describe('templatedTextReads', () => {
  it('reads storage presence under the shared key, always enabled, passing the signal', async () => {
    const { api, getStorageInfo } = stubApi();
    const { storage } = templatedTextReads(api);
    const signal = new AbortController().signal;

    expect(storage.queryKey).toEqual(storageInfoKey);
    expect(storage.enabled).toBe(true);
    await expect(storage.queryFn({ signal })).resolves.toEqual({ present: true });
    expect(getStorageInfo).toHaveBeenCalledWith(signal);
  });

  it('gates the template names on a present storage backend', () => {
    const { api } = stubApi();
    const { templateNames } = templatedTextReads(api);

    expect(templateNames(undefined).enabled).toBe(false);
    expect(templateNames({ present: false }).enabled).toBe(false);
    expect(templateNames({ present: true }).enabled).toBe(true);
  });

  it('reads the template names under the shared key, passing the signal', async () => {
    const { api, listTemplates } = stubApi();
    const read = templatedTextReads(api).templateNames({ present: true });
    const signal = new AbortController().signal;

    expect(read.queryKey).toEqual(templateNamesKey);
    await expect(read.queryFn({ signal })).resolves.toEqual(['t1']);
    expect(listTemplates).toHaveBeenCalledWith(signal);
  });
});

function query<T>(over: {
  data?: T;
  isPending?: boolean;
  isError?: boolean;
  isLoadingError?: boolean;
  error?: unknown;
}) {
  return {
    isPending: false,
    isError: false,
    isLoadingError: false,
    error: null,
    refetch: vi.fn(),
    ...over,
  };
}

describe('templatedTextCatalog', () => {
  it('offers the fetched names while storage is present', () => {
    const catalog = templatedTextCatalog(
      query({ data: { present: true } }),
      query({ data: ['t1', 't2'] }),
    );

    expect(catalog).toMatchObject({
      templates: [{ id: 't1' }, { id: 't2' }],
      loading: false,
      error: undefined,
      storageAbsent: false,
      storagePresenceLoading: false,
    });
  });

  it('offers no names and marks storage absent when it is not present', () => {
    const catalog = templatedTextCatalog(
      query({ data: { present: false } }),
      query({ data: ['stale'], isPending: true }),
    );

    expect(catalog).toMatchObject({ templates: [], loading: false, storageAbsent: true });
  });

  it('loads presence until it is known', () => {
    const catalog = templatedTextCatalog(
      query<{ present: boolean }>({ isPending: true }),
      query<string[]>({ isPending: true }),
    );

    expect(catalog).toMatchObject({ templates: [], storagePresenceLoading: true });
  });

  it('surfaces a presence failure first and retries presence', () => {
    const storage = query<{ present: boolean }>({
      isError: true,
      error: new Error('presence down'),
    });
    const templates = query<string[]>({ isError: true, error: new Error('names down') });
    const catalog = templatedTextCatalog(storage, templates);

    expect(catalog.error).toBe('presence down');
    catalog.onRetry?.();
    expect(storage.refetch).toHaveBeenCalledOnce();
    expect(templates.refetch).not.toHaveBeenCalled();
  });

  it('surfaces a names failure once presence is known and retries the names', () => {
    const storage = query({ data: { present: true }, isError: true, error: new Error('later') });
    const templates = query<string[]>({
      isError: true,
      isLoadingError: true,
      error: new Error('names down'),
    });
    const catalog = templatedTextCatalog(storage, templates);

    expect(catalog.error).toBe('names down');
    catalog.onRetry?.();
    expect(templates.refetch).toHaveBeenCalledOnce();
    expect(storage.refetch).not.toHaveBeenCalled();
  });

  it('keeps the names over a failed re-read, which its host says', () => {
    const catalog = templatedTextCatalog(
      query({ data: { present: true } }),
      query({ data: ['digest'], isError: true, error: new Error('templates down') }),
    );

    expect(catalog.error).toBeUndefined();
    expect(catalog.templates).toEqual([{ id: 'digest' }]);
  });
});
