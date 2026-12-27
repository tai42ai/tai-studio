/**
 * The upload selection reader: one `.json` document, optionally one `.jq` file, told apart by
 * extension; every other selection is a loud human message.
 */
import { describe, expect, it } from 'vitest';

import { readUploadSelection } from './readUploadSelection';

function file(name: string, text: string): File {
  return new File([text], name);
}

const json = (name = 'notes.json'): File =>
  file(name, JSON.stringify({ kind: 'state-template', name: 'notes' }));
const jq = (name = 'notes.jq'): File => file(name, 'def notes_count: length;\n');

describe('readUploadSelection', () => {
  it('reads a lone .json document with no jq file', async () => {
    const selection = await readUploadSelection([json()]);
    expect(selection).toEqual({ document: { kind: 'state-template', name: 'notes' } });
  });

  it('reads a .json document and its .jq file, in either order', async () => {
    const selection = await readUploadSelection([jq(), json()]);
    expect(selection.document).toEqual({ kind: 'state-template', name: 'notes' });
    expect(selection.jq).toEqual({ fileName: 'notes.jq', text: 'def notes_count: length;\n' });
  });

  it('matches the extensions case-insensitively', async () => {
    const selection = await readUploadSelection([json('NOTES.JSON'), jq('Notes.JQ')]);
    expect(selection.jq?.fileName).toBe('Notes.JQ');
  });

  it('refuses a selection with no .json document', async () => {
    await expect(readUploadSelection([jq()])).rejects.toThrow(
      'Choose a .json document (and, for a state template, at most one .jq file).',
    );
  });

  it('refuses two .json documents', async () => {
    await expect(readUploadSelection([json('a.json'), json('b.json')])).rejects.toThrow(
      'Choose a .json document (and, for a state template, at most one .jq file).',
    );
  });

  it('refuses two .jq files', async () => {
    await expect(readUploadSelection([json(), jq('a.jq'), jq('b.jq')])).rejects.toThrow(
      'Choose a .json document (and, for a state template, at most one .jq file).',
    );
  });

  it('refuses a file that is neither .json nor .jq, naming it', async () => {
    await expect(readUploadSelection([json(), file('notes.txt', 'x')])).rejects.toThrow(
      "'notes.txt' is neither a .json document nor a .jq file.",
    );
  });

  it('refuses a document that is not valid JSON', async () => {
    await expect(readUploadSelection([file('x.json', 'not json')])).rejects.toThrow(
      /^This file is not valid JSON: /,
    );
  });

  it('refuses a document that is not a JSON object', async () => {
    await expect(readUploadSelection([file('x.json', '[]')])).rejects.toThrow(
      'This file must be a JSON object.',
    );
  });

  it('refuses a document with a number that cannot be held exactly, naming it', async () => {
    await expect(
      readUploadSelection([file('x.json', '{"id": 123456789012345678}')]),
    ).rejects.toThrow(
      'The number 123456789012345678 cannot be kept exactly, so another one would be sent.',
    );
  });
});
