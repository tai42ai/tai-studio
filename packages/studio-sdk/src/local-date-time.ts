/**
 * A `date-time` value and the wall clock a native `datetime-local` control holds
 * (`YYYY-MM-DDTHH:mm[:ss]`, no zone). The control's clock is the browser's own.
 */

const two = (part: number): string => String(part).padStart(2, '0');

/** An instant as the browser's wall clock, to the minute. */
export function clockToTheMinute(instant: Date): string {
  const date = [
    String(instant.getFullYear()).padStart(4, '0'),
    two(instant.getMonth() + 1),
    two(instant.getDate()),
  ].join('-');
  return `${date}T${two(instant.getHours())}:${two(instant.getMinutes())}`;
}

/** An instant as the browser's wall clock, to the second only where it has one. */
function wallClock(instant: Date): string {
  const seconds = instant.getSeconds();
  return clockToTheMinute(instant) + (seconds === 0 ? '' : `:${two(seconds)}`);
}

/** What the control shows for a `date-time` value: `''` for one that names no instant. */
export function clockOfInstant(value: string): string {
  // RFC 3339 allows lower-case `t` and `z`, which `Date` need not read.
  const instant = new Date(value.toUpperCase());
  return Number.isNaN(instant.getTime()) ? '' : wallClock(instant);
}

/** The RFC 3339 instant the control's clock names, with the browser's offset on that day. */
export function instantOfClock(clock: string): string {
  const instant = new Date(clock);
  if (Number.isNaN(instant.getTime())) return '';
  const local = wallClock(instant);
  const offset = -instant.getTimezoneOffset();
  const ahead = Math.abs(offset);
  const zone = `${offset < 0 ? '-' : '+'}${two(Math.floor(ahead / 60))}:${two(ahead % 60)}`;
  return `${local}${instant.getSeconds() === 0 ? ':00' : ''}${zone}`;
}
