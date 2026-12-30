/** Which sign-in service the credentials form starts on. */
import { expect, it } from 'vitest';

import { signInChoice } from './sign-in-service';

const A = 'https://auth-a.example.net';
const B = 'https://auth-b.example.net';

it.each([
  { what: 'the one listed', listed: [A], stored: null, preselected: A, unlisted: null },
  { what: 'none of several', listed: [A, B], stored: null, preselected: null, unlisted: null },
  { what: 'the stored one of several', listed: [A, B], stored: B, preselected: B, unlisted: null },
  {
    what: 'the one listed over a stored one gone',
    listed: [A],
    stored: B,
    preselected: A,
    unlisted: B,
  },
  {
    what: 'none over a stored one gone',
    listed: [A, B],
    stored: 'https://c.example',
    preselected: null,
    unlisted: 'https://c.example',
  },
])('starts on $what', ({ listed, stored, preselected, unlisted }) => {
  expect(signInChoice(listed, stored)).toEqual({ preselected, unlisted });
});
