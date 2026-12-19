/** Every listing of a session's workspace; a directory's own adds its path. */
export const workspaceFilesKey = (sessionId: string) => ['sessions', 'files', sessionId] as const;
