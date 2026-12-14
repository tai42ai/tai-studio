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
