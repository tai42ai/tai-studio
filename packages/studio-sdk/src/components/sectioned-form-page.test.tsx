import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { SectionedFormPage } from './sectioned-form-page';

const SECTIONS = [
  { id: 'identity', title: 'Identity' },
  { id: 'tools', title: 'Tools' },
];

describe('SectionedFormPage', () => {
  it('links each section from the named nav, in order, to its anchor', () => {
    render(
      <SectionedFormPage sections={SECTIONS} navLabel="Agent sections">
        <section id="identity">one</section>
        <section id="tools">two</section>
      </SectionedFormPage>,
    );
    const nav = screen.getByRole('navigation', { name: 'Agent sections' });
    const links = within(nav).getAllByRole('link');
    expect(links.map((link) => link.textContent)).toEqual(['Identity', 'Tools']);
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['#identity', '#tools']);
  });

  it('draws the rail as a complementary region only when given', () => {
    const { rerender } = render(
      <SectionedFormPage sections={SECTIONS} navLabel="Agent sections">
        <p>form</p>
      </SectionedFormPage>,
    );
    expect(screen.queryByRole('complementary')).toBeNull();
    rerender(
      <SectionedFormPage sections={SECTIONS} navLabel="Agent sections" rail={<p>versions</p>}>
        <p>form</p>
      </SectionedFormPage>,
    );
    expect(screen.getByRole('complementary')).toHaveTextContent('versions');
  });
});

describe('SectionedFormPage navigation', () => {
  it('a click scrolls to the section and focuses it, leaving the URL as it was', async () => {
    const before = window.location.href;
    render(
      <SectionedFormPage sections={SECTIONS} navLabel="Agent sections">
        <section id="identity" tabIndex={-1}>
          one
        </section>
        <section id="tools" tabIndex={-1}>
          two
        </section>
      </SectionedFormPage>,
    );
    const tools = document.getElementById('tools');
    if (tools === null) throw new Error('no tools section');
    const scroll = vi.spyOn(tools, 'scrollIntoView');
    await userEvent.setup().click(screen.getByRole('link', { name: 'Tools' }));
    expect(scroll).toHaveBeenCalledWith({ block: 'start' });
    expect(tools).toHaveFocus();
    expect(window.location.href).toBe(before);
  });

  it("offsets the scroll to each section of the page's form", () => {
    const sheet = readFileSync(
      resolve(dirname(fileURLToPath(import.meta.url)), 'components.css'),
      'utf8',
    );
    const selectors = [...sheet.matchAll(/([^{}]+)\{[^}]*scroll-margin-top:[^}]*\}/g)]
      .map((match) => match[1]?.trim() ?? '')
      .filter((selector) => selector.includes('.tai-form-page-body'));
    expect(selectors).toHaveLength(1);
    render(
      <SectionedFormPage sections={SECTIONS} navLabel="Agent sections">
        <form aria-label="Agent">
          <section id="identity">one</section>
          <section id="tools">two</section>
        </form>
      </SectionedFormPage>,
    );
    for (const id of ['identity', 'tools']) {
      expect(document.getElementById(id)?.matches(selectors[0] ?? '')).toBe(true);
    }
  });
});
