/** The writing direction an element is drawn in, whether a `dir` above it says so or its own text does. */
export function drawnDirection(element: Element): 'ltr' | 'rtl' {
  return getComputedStyle(element).direction === 'rtl' ? 'rtl' : 'ltr';
}
