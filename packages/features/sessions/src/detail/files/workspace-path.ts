/** Paths under a session's workspace, as its files routes take them: the root is the empty path. */

const WORKSPACE = '/workspace';

export const joinPath = (folder: string, name: string): string =>
  folder === '' ? name : `${folder}/${name}`;

export const fileName = (path: string): string => path.slice(path.lastIndexOf('/') + 1);

export interface PathSegment {
  readonly name: string;
  readonly path: string;
}

/** The workspace, then each directory down to `path`. */
export function pathSegments(path: string): PathSegment[] {
  const segments: PathSegment[] = [{ name: WORKSPACE, path: '' }];
  let reached = '';
  for (const name of path === '' ? [] : path.split('/')) {
    reached = joinPath(reached, name);
    segments.push({ name, path: reached });
  }
  return segments;
}

/** Where a picked file goes in the workspace, and the path its row shows. */
export interface Placement {
  readonly to: string;
  readonly shown: string;
}

export const placeFile =
  (folder: string) =>
  ({ name }: File): Placement => ({ to: joinPath(folder, name), shown: name });

/** A picked folder keeps its own name, which opens the path the picker reports. */
export const placeFolder =
  (folder: string) =>
  ({ webkitRelativePath: path }: File): Placement => ({ to: joinPath(folder, path), shown: path });

/** What the picked folder holds, without the folder itself. */
export const placeContents =
  (folder: string) =>
  ({ webkitRelativePath: path }: File): Placement => {
    const to = joinPath(folder, path.slice(path.indexOf('/') + 1));
    return { to, shown: to };
  };
