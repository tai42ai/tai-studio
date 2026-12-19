/** A 401 as the API client rejects with it: the stored credential is dead. */
export function deadCredential(): Error {
  return Object.assign(new Error('unauthorized'), { name: 'ApiUnauthorizedError', status: 401 });
}
