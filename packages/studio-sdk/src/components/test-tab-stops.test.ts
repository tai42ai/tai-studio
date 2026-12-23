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
  it('reads an arrow member of an object, not its parameter default', () => {
    const stops = stopsOf({
      'member.tsx': `
const s = { p: (b = 'tai-def') => b };

export const Press = () => <button className={s.p('tai-x')} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-x'] }]);
  });

  it('reads an arrow const of a function body, not its parameter default', () => {
    const stops = stopsOf({
      'inner.tsx': `
function cls() {
  const f = (b = 'tai-def') => b;
  return f('tai-x');
}

export const Press = () => <button className={cls()} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-x'] }]);
  });

  it('reads the value of a reached const, not its type annotation or assertion', () => {
    const stops = stopsOf({
      'typed.tsx': `
function cls() {
  const v: 'tai-t' = 'tai-x' as 'tai-x';
  return v;
}

export const Press = () => <button className={cls()} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-x'] }]);
  });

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

  it('reads a shorthand tabIndex in a spread as written, so each is a stop', () => {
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
    expect(stops).toEqual([
      { element: 'div', classes: ['.tai-region'] },
      { element: 'div', classes: ['.tai-hidden'] },
    ]);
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

  it('reads a tag rendered by a destructured parameter default', () => {
    const stops = stopsOf({
      'menu.tsx': `
export function Menu({ trigger = <button className="tai-trigger" /> }) {
  return <div>{trigger}</div>;
}
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-trigger'] }]);
  });

  it('reads a tag rendered by a render-prop default', () => {
    const stops = stopsOf({
      'list.tsx': `
export function List({ render = (x: string) => <button className="tai-item">{x}</button> }) {
  return render('a');
}
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-item'] }]);
  });

  it('reads a tag rendered by an arrow parameter default', () => {
    const stops = stopsOf({
      'row.tsx': `
export const Row = (x = <a href="#" className="tai-row-link" />) => <div>{x}</div>;
`,
    });
    expect(stops).toEqual([{ element: 'a', classes: ['.tai-row-link'] }]);
  });

  it('follows an instantiation expression in value position', () => {
    const stops = stopsOf({
      'paint.tsx': `
function paint<T>(b: T) {
  return 'tai-x';
}
const p = paint<string>;

export const B = () => <button className={p('')} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-x'] }]);
  });

  it('reads no value from an interface declared in a reached body', () => {
    const stops = stopsOf({
      'shape.tsx': `
function cls() {
  interface P {
    'tai-ghost': string;
  }
  return 'tai-x';
}

export const B = () => <button className={cls()} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-x'] }]);
  });

  it('reads no value from an implements clause naming a merged const', () => {
    const stops = stopsOf({
      'merged.tsx': `
interface Base {}
const Base = 'tai-merged';

function cls() {
  class K implements Base {}
  return 'tai-x';
}

export const B = () => <button className={cls()} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-x'] }]);
  });

  it('follows the base a class extends', () => {
    const stops = stopsOf({
      'extends.tsx': `
const Base = class {
  c = 'tai-base';
};

function cls() {
  class K extends Base {}
  return 'tai-x';
}

export const B = () => <button className={cls()} />;
`,
    });
    expect(stops).toEqual([{ element: 'button', classes: ['.tai-x', '.tai-base'] }]);
  });

  it('reads no value from a reassigned let', () => {
    const stops = stopsOf({
      'let.tsx': `
let c = 'tai-a';
c = 'tai-b';

export const C = () => <button className={c} />;
`,
    });
    expect(stops).toEqual([]);
  });
});
