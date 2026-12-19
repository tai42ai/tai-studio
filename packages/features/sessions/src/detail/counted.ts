/** A count and its unit, in the plural unless one: "1 hour", "2 hours". */
export const counted = (count: number, unit: string): string =>
  `${String(count)} ${unit}${count === 1 ? '' : 's'}`;
