import { describe, expect, it } from 'vitest';

import {
  type StoragePresenceQueryLike,
  templatedTextCatalog,
  type TemplateNamesQueryLike,
} from './templated-text-catalog';

const present: StoragePresenceQueryLike = {
  data: { present: true },
  isPending: false,
  isError: false,
  error: null,
  refetch: () => Promise.resolve(),
};

function names(over: Partial<TemplateNamesQueryLike>): TemplateNamesQueryLike {
  return {
    data: undefined,
    isPending: false,
    isError: false,
    isLoadingError: false,
    error: null,
    refetch: () => Promise.resolve(),
    ...over,
  };
}

describe('templatedTextCatalog', () => {
  it('walls the names with the server text when their opening read fails', () => {
    const catalog = templatedTextCatalog(
      present,
      names({ isError: true, isLoadingError: true, error: new Error('templates down') }),
    );
    expect(catalog.error).toBe('templates down');
    expect(catalog.templates).toEqual([]);
  });

  it('keeps the names over a failed re-read, which its host says', () => {
    const catalog = templatedTextCatalog(
      present,
      names({ data: ['digest'], isError: true, error: new Error('templates down') }),
    );
    expect(catalog.error).toBeUndefined();
    expect(catalog.templates).toEqual([{ id: 'digest' }]);
  });
});
