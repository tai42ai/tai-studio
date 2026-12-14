import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { tabStopsIn } from './test-tab-stops';

const fixtures: string[] = [];

afterEach(() => {
  for (const root of fixtures.splice(0)) rmSync(root, { recursive: true, force: true });
});

/** The tab stops `modules` render, each written as a file of one fixture directory. */
function stopsOf(modules: Record<string, string>): { element: string; classes: string[] }[] {
  const root = mkdtempSync(join(tmpdir(), 'tai-tab-stops-'));
  fixtures.push(root);
  const files = Object.entries(modules).map(([name, source]) => {
    const path = join(root, name);
    writeFileSync(path, source);
    return path;
  });
  return tabStopsIn(files).map(({ element, classes }) => ({ element, classes }));
}

describe('tabStopsIn', () => {
  it('reads past a comment holding a quote, the parameter still shadowing', () => {
    const stops = stopsOf({
      'surface.tsx': `
function paint(base: string): string {
  // the caller's base wins
  return base;
}

export function Panel() {
  const base = 'tai-panel';
  return <div className={paint(base)} />;
}

export function Press() {
  return <button className={paint('tai-press')} />;
}
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-press'] }]);
  });

  it('follows an arrow held by a const, the const visible outside the arrow', () => {
    const stops = stopsOf({
      'tab.tsx': `
export const tabClass = (on: boolean) => (on ? 'tai-tab-on' : 'tai-tab');

export function Tab() {
  return <button className={tabClass(true)} />;
}
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-tab-on', '.tai-tab'] }]);
  });

  it('lets a parameter of an arrow with a return type shadow a module const', () => {
    const stops = stopsOf({
      'tone.tsx': `
const tone = 'tai-loud';
const paint = (tone: string): string => tone;

export function Quiet() {
  return <button className={paint('tai-quiet')} />;
}
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-quiet'] }]);
  });

  it('reads a parameter as the parameter, not a same-named const of another function', () => {
    const stops = stopsOf({
      'surface.tsx': `
function paint(base: string, extra: string | undefined): string {
  return extra === undefined ? base : \`\${base} \${extra}\`;
}

export function Panel() {
  const base = 'tai-panel';
  return <div className={paint(base, undefined)} />;
}

export function Press() {
  return <button className={paint('tai-press', undefined)} />;
}
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-press'] }]);
  });

  it('reads a const of the function the tag is written in', () => {
    const stops = stopsOf({
      'link.tsx': `
export function Link() {
  const classes = 'tai-link';
  return <a href="/" className={classes} />;
}
`,
    });
    expect(stops).toEqual([{ element: 'a', classes: ['.tai-link'] }]);
  });

  it('follows a name into the module a relative import names', () => {
    const stops = stopsOf({
      'classes.ts': `export const FIELD_CLASS = 'tai-field';\n`,
      'field.tsx': `
import { FIELD_CLASS } from './classes';

export function Field() {
  return <input className={FIELD_CLASS} />;
}
`,
    });
    expect(stops).toEqual([{ element: 'input', classes: ['.tai-field'] }]);
  });

  it("reads an arrow const's body, not its parameter default", () => {
    const stops = stopsOf({
      'paint.tsx': `
const paint = (base = 'tai-default') => base;

export const Press = () => <button className={paint('tai-press')} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-press'] }]);
  });

  it("reads an arrow const's body, not its parameter type", () => {
    const stops = stopsOf({
      'pick.tsx': `
const pick = (t: 'tai-a' | 'tai-b') => 'tai-c';

export const Pick = () => <button className={pick('tai-a')} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-a', '.tai-c'] }]);
  });

  it('reads a spread tabIndex written as a shorthand property', () => {
    const stops = stopsOf({
      'region.tsx': `
function useRegion() {
  const tabIndex = 0;
  return { tabIndex };
}

function useHidden() {
  const tabIndex = -1;
  return { tabIndex };
}

export const Region = () => {
  const region = useRegion();
  return <div {...region} className="tai-region" />;
};

export const Hidden = () => {
  const hidden = useHidden();
  return <div {...hidden} className="tai-hidden" />;
};
`,
    });
    expect(stops).toEqual([{ element: 'div', classes: ['.tai-region'] }]);
  });

  it('follows a member of a relative namespace import', () => {
    const stops = stopsOf({
      'classes.ts': `export const FIELD_CLASS = 'tai-field';\n`,
      'field.tsx': `
import * as classes from './classes';

export const Field = () => <input className={classes.FIELD_CLASS} />;
`,
    });
    expect(stops).toEqual([{ element: 'input', classes: ['.tai-field'] }]);
  });

  it('lets an arrow parameter shadow a module const of its name', () => {
    const stops = stopsOf({
      'list.tsx': `
const tone = 'tai-loud';

export function List({ tones }: { tones: string[] }) {
  return tones.map((tone) => <button className={tone} />);
}
`,
    });
    expect(stops).toEqual([]);
  });
});
