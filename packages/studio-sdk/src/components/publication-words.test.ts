import type { PageKind } from '@tai42/api-client';
import { describe, expect, it } from 'vitest';

import {
  publicationKindChoices,
  publicationKindLabel,
  publicationNameHelp,
  publicationStateLabel,
  publishedFilesLabel,
} from './publication-words';

const CHAT: PageKind = { name: 'chat', label: 'Chat', target_help: 'The route.' };
const FILES = { count: 2, bytes: 1536 };

describe("a publication's kinds", () => {
  it('offers Files and App, then each page kind by its label', () => {
    expect(publicationKindChoices([CHAT])).toEqual([
      { value: 'files', label: 'Files' },
      { value: 'app', label: 'App' },
      { value: 'chat', label: 'Chat' },
    ]);
  });

  it('labels a page kind the deployment has no more by its name', () => {
    expect(publicationKindLabel('app', [])).toBe('App');
    expect(publicationKindLabel('chat', [CHAT])).toBe('Chat');
    expect(publicationKindLabel('chat', [])).toBe('chat');
  });
});

describe("a publication's words", () => {
  it('names the publish domain in the help of a name', () => {
    expect(publicationNameHelp('example.com')).toBe(
      'Lower-case letters, digits and hyphens, at most 53. The address becomes <name>.example.com.',
    );
  });

  it('counts the files of a version and their size', () => {
    expect(publishedFilesLabel(FILES)).toBe('2 files, 1.5 KB');
    expect(publishedFilesLabel({ count: 1, bytes: 5 })).toBe('1 file, 5 B');
  });
});

describe('publicationStateLabel', () => {
  it('reads files and pages as Serving, and files with no content as Nothing published', () => {
    const row = { enabled: true, app_state: null };
    expect(publicationStateLabel({ ...row, kind: 'files', files: FILES })).toBe('Serving');
    expect(publicationStateLabel({ ...row, kind: 'files', files: null })).toBe('Nothing published');
    expect(publicationStateLabel({ ...row, kind: 'chat', files: null })).toBe('Serving');
  });

  it.each([
    ['nothing published', 'Nothing published'],
    ['asleep', 'Asleep'],
    ['starting', 'Starting'],
    ['up', 'Up'],
    ['failed', 'Failed'],
  ] as const)("reads an app's %s as %s", (state, label) => {
    const app = { enabled: true, kind: 'app', files: FILES, app_state: state };
    expect(publicationStateLabel(app)).toBe(label);
    expect(publicationStateLabel({ ...app, enabled: false })).toBe('Disabled');
  });
});
