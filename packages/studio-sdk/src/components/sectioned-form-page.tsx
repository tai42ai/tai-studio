/**
 * `SectionedFormPage` — the body of a full-page editor: a sticky nav of the form's
 * sections on the left, the form in the middle and an optional rail on the right. Each
 * nav entry is a link to its section's anchor; a plain click scrolls to the section and
 * moves focus there without touching the URL, so no history entry is made and a page's
 * navigation guard is never asked. Below 1024 px the nav and the rail stack above and
 * below the form.
 */
import type { MouseEvent, ReactNode } from 'react';

/** One section of the form, as its nav entry names it. */
export interface FormPageSection {
  /** The section element's id, the anchor its nav entry links to; the element takes focus (`tabIndex={-1}`). */
  readonly id: string;
  readonly title: string;
}

export interface SectionedFormPageProps {
  readonly sections: readonly FormPageSection[];
  /** The nav's accessible name. */
  readonly navLabel: string;
  /** The form, whose sections carry the ids `sections` names. */
  readonly children: ReactNode;
  readonly rail?: ReactNode;
}

/** Scroll to the section and focus it, in place of the fragment navigation a link makes. */
function goToSection(event: MouseEvent<HTMLAnchorElement>, id: string): void {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
    return;
  const target = document.getElementById(id);
  if (target === null) return;
  event.preventDefault();
  target.scrollIntoView({ block: 'start' });
  target.focus({ preventScroll: true });
}

export function SectionedFormPage({
  sections,
  navLabel,
  children,
  rail,
}: SectionedFormPageProps): ReactNode {
  return (
    <div className="tai-form-page" data-rail={rail === undefined ? 'none' : 'shown'}>
      <nav className="tai-form-page-nav" aria-label={navLabel}>
        <ul>
          {sections.map((section) => (
            <li key={section.id}>
              <a
                className="tai-form-page-nav-link"
                href={`#${section.id}`}
                onClick={(event) => {
                  goToSection(event, section.id);
                }}
              >
                {section.title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <div className="tai-form-page-body">{children}</div>
      {rail === undefined ? null : <aside className="tai-form-page-rail">{rail}</aside>}
    </div>
  );
}
