import { counted } from '../counted';

/** How long a session idles before its sandbox stops: whole minutes, seconds where under one. */
export function idleShutdownWords(seconds: number): string {
  return seconds < 60 ? counted(seconds, 'second') : counted(Math.round(seconds / 60), 'minute');
}
