/**
 * Read an upload door's file selection: one `.json` document, parsed as a JSON object, and
 * optionally one `.jq` file (a state template's jq file), told apart by extension. Any other
 * selection throws a loud, human message. Shared by the states and state-template upload doors.
 */
import { errorMessage, inexactNumberError } from '@tai42/studio-sdk';

/** A chosen `.jq` file: its name (for the confirm's copy) and its text. */
export interface UploadJqFile {
  readonly fileName: string;
  readonly text: string;
}

export interface UploadSelection {
  readonly document: Record<string, unknown>;
  readonly jq?: UploadJqFile;
}

const SELECTION_RULE = 'Choose a .json document (and, for a state template, at most one .jq file).';

function hasExtension(file: File, extension: string): boolean {
  return file.name.toLowerCase().endsWith(extension);
}

/** Parse `file`'s text as a JSON object; throws a human message on bad JSON, a
 * non-object value or a number that cannot be held exactly. */
async function readJsonObjectFile(file: File): Promise<Record<string, unknown>> {
  const text = await file.text();
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new Error(`This file is not valid JSON: ${errorMessage(error)}`, { cause: error });
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    throw new Error('This file must be a JSON object.');
  }
  const inexact = inexactNumberError(text);
  if (inexact !== undefined) throw new Error(inexact);
  return parsed as Record<string, unknown>;
}

export async function readUploadSelection(files: Iterable<File>): Promise<UploadSelection> {
  const documents: File[] = [];
  const jqFiles: File[] = [];
  for (const file of files) {
    if (hasExtension(file, '.json')) documents.push(file);
    else if (hasExtension(file, '.jq')) jqFiles.push(file);
    else throw new Error(`'${file.name}' is neither a .json document nor a .jq file.`);
  }
  const [documentFile] = documents;
  if (documentFile === undefined || documents.length > 1 || jqFiles.length > 1) {
    throw new Error(SELECTION_RULE);
  }
  const document = await readJsonObjectFile(documentFile);
  const [jqFile] = jqFiles;
  if (jqFile === undefined) return { document };
  return { document, jq: { fileName: jqFile.name, text: await jqFile.text() } };
}
