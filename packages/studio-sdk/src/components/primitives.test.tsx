import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createRef, Profiler, type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { describe, expect, it, vi } from 'vitest';

import * as barrel from '../index';
import { AlertTriangleIcon, XCircleIcon } from './icons';
import {
  ActionButton,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Skeleton,
  Spinner,
} from './primitives';

/**
 * Watches the button for native `disabled`; the returned check fails if it was written since. A
 * browser drops the focus the moment the attribute is set, where jsdom keeps it.
 */
function watchNativeDisabled(button: HTMLElement): () => void {
  const written = new MutationObserver(() => undefined);
  written.observe(button, { attributeFilter: ['disabled'] });
  return () => {
    expect(written.takeRecords()).toEqual([]);
    written.disconnect();
  };
}

/** Focuses with no focus event, as a browser does while its window is away; jsdom always sends one. */
function focusUntold(button: HTMLElement): void {
  const silence = (event: Event): void => {
    event.stopImmediatePropagation();
  };
  window.addEventListener('focusin', silence, true);
  try {
    button.focus();
  } finally {
    window.removeEventListener('focusin', silence, true);
  }
}

describe('the link-safety pair on the published surface', () => {
  it('publishes BOTH halves, so a caller never re-parses to get the URL', () => {
    // The barrel published only the boolean half, which forced every caller that
    // wanted the URL into `isSafeHttpUrl(u) && new URL(u)` — parsing twice, and
    // parsing the second time OUTSIDE the check that judged it.
    expect(typeof barrel.isSafeHttpUrl).toBe('function');
    expect(typeof barrel.safeHttpUrl).toBe('function');
    expect(barrel.safeHttpUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(barrel.safeHttpUrl('javascript:alert(1)')).toBeUndefined();
    expect(barrel.isSafeHttpUrl('javascript:alert(1)')).toBe(false);
  });

  it('rejects userinfo, which `.href` would preserve into a host-confusing anchor', () => {
    // `https://trusted.com@evil.com` reads as trusted.com but navigates to
    // evil.com; re-serialization keeps the `user:pass@`, so the anchor lies.
    expect(barrel.safeHttpUrl('https://evil.com@real.com')).toBeUndefined();
    expect(barrel.safeHttpUrl('https://trusted.com@evil.com')).toBeUndefined();
    expect(barrel.safeHttpUrl('https://user:pass@evil.com')).toBeUndefined();
    expect(barrel.isSafeHttpUrl('https://trusted.com@evil.com')).toBe(false);
  });

  it('round-trips a credential-free URL through query, fragment, and port', () => {
    expect(barrel.safeHttpUrl('https://example.com/a')).toBe('https://example.com/a');
    expect(barrel.safeHttpUrl('https://example.com:8443/a?x=1#frag')).toBe(
      'https://example.com:8443/a?x=1#frag',
    );
    expect(barrel.isSafeHttpUrl('https://example.com/a')).toBe(true);
  });
});

describe('Button', () => {
  it('renders an accessible button and fires onClick', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Run</Button>);
    const button = screen.getByRole('button', { name: 'Run' });
    expect(button).toBeInTheDocument();
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('in flight keeps focus, is aria-disabled not disabled, and reads "<pendingLabel>…" alone', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const view = render(
      <Button onClick={onClick} pendingLabel="Saving">
        Save
      </Button>,
    );
    screen.getByRole('button', { name: 'Save' }).focus();
    view.rerender(
      <Button onClick={onClick} pending pendingLabel="Saving">
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Saving…' });
    expect(button).toHaveFocus();
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveTextContent(/^Saving…$/);
    await user.click(button);
    await user.keyboard('{Enter}');
    await user.keyboard(' ');
    expect(onClick).not.toHaveBeenCalled();
  });

  it('held by aria-disabled it takes no press and keeps the focus', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => {
      event.preventDefault();
    });
    const form = (held: boolean | 'true' | 'false') => (
      <form onSubmit={onSubmit}>
        <Button type="submit" onClick={onClick} aria-disabled={held}>
          Save
        </Button>
      </form>
    );
    const view = render(form(false));
    const button = screen.getByRole('button', { name: 'Save' });
    button.focus();
    for (const held of [true, 'true'] as const) {
      view.rerender(form(held));
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button).not.toHaveAttribute('disabled');
      await user.click(button);
      await user.keyboard('{Enter}');
      expect(button).toHaveFocus();
    }
    expect(onClick).not.toHaveBeenCalled();
    expect(onSubmit).not.toHaveBeenCalled();

    view.rerender(form('false'));
    expect(button).not.toHaveAttribute('aria-disabled');
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('turned off while it has the focus it is held, and natively disabled once the focus leaves', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const page = (off: boolean) => (
      <>
        <Button disabled={off} onClick={onClick} onFocus={onFocus} onBlur={onBlur}>
          Delete
        </Button>
        <Button>Next</Button>
      </>
    );
    const view = render(page(false));
    const button = screen.getByRole('button', { name: 'Delete' });
    await user.click(button);
    expect(onFocus).toHaveBeenCalledTimes(1);

    view.rerender(page(true));
    expect(button).toHaveFocus();
    expect(button).not.toHaveAttribute('disabled');
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.click(button);
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);

    // The window losing the focus blurs the button and leaves it the document's active element.
    fireEvent.blur(button);
    expect(button).not.toHaveAttribute('disabled');

    await user.tab();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    expect(onBlur).toHaveBeenCalledTimes(2);
    expect(button).toHaveAttribute('disabled');
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('turned off, on and off again on a focus no event told, it is held each time', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const onFocus = vi.fn();
    const onBlur = vi.fn();
    const page = (off: boolean) => (
      <Button disabled={off} onClick={onClick} onFocus={onFocus} onBlur={onBlur}>
        Delete
      </Button>
    );
    const view = render(page(false));
    const button = screen.getByRole('button', { name: 'Delete' });
    focusUntold(button);
    const expectNoNativeWrite = watchNativeDisabled(button);

    view.rerender(page(true));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    await user.keyboard('{Enter}');
    expect(onClick).not.toHaveBeenCalled();

    view.rerender(page(false));
    expect(button).not.toHaveAttribute('aria-disabled');
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);

    view.rerender(page(true));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).toHaveFocus();
    expectNoNativeWrite();
    expect(onFocus).not.toHaveBeenCalled();
    expect(onBlur).not.toHaveBeenCalled();
  });

  it('left and focused again before it is turned off, it is held', async () => {
    const user = userEvent.setup();
    const page = (off: boolean) => (
      <>
        <Button disabled={off}>Delete</Button>
        <Button>Next</Button>
      </>
    );
    const view = render(page(false));
    const button = screen.getByRole('button', { name: 'Delete' });
    await user.tab();
    await user.tab();
    await user.tab({ shift: true });
    expect(button).toHaveFocus();
    const expectNoNativeWrite = watchNativeDisabled(button);

    view.rerender(page(true));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();
  });

  it('commits nothing when the focus leaves a button that is on', async () => {
    const user = userEvent.setup();
    const onRender = vi.fn();
    render(
      <Profiler id="button" onRender={onRender}>
        <Button>Export</Button>
      </Profiler>,
    );
    await user.tab();
    expect(screen.getByRole('button', { name: 'Export' })).toHaveFocus();
    const settled = onRender.mock.calls.length;
    await user.tab();
    expect(document.body).toHaveFocus();
    expect(onRender).toHaveBeenCalledTimes(settled);
  });

  it('held, the focus leaves and returns in one task: still held, nothing written', async () => {
    const user = userEvent.setup();
    const page = (off: boolean) => (
      <>
        <Button disabled={off}>Delete</Button>
        <Button>Next</Button>
      </>
    );
    const view = render(page(false));
    const button = screen.getByRole('button', { name: 'Delete' });
    await user.tab();
    view.rerender(page(true));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    const expectNoNativeWrite = watchNativeDisabled(button);

    // A focus trap puts a focus that left back before the task ends.
    act(() => {
      screen.getByRole('button', { name: 'Next' }).focus();
      button.focus();
    });
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();

    await user.tab();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    expect(button).toHaveAttribute('disabled');
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('turned off in a commit whose effect focuses it, it is held', async () => {
    const user = userEvent.setup();
    function Page({ off }: { readonly off: boolean }) {
      const ref = useRef<HTMLButtonElement>(null);
      useEffect(() => {
        if (off) ref.current?.focus();
      }, [off]);
      return (
        <>
          <Button ref={ref} disabled={off}>
            Delete
          </Button>
          <Button>Next</Button>
        </>
      );
    }
    const view = render(<Page off={false} />);
    const button = screen.getByRole('button', { name: 'Delete' });
    const expectNoNativeWrite = watchNativeDisabled(button);
    view.rerender(<Page off />);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();

    await user.tab();
    expect(button).toHaveAttribute('disabled');
  });

  it('turned off in a commit whose layout effect, after it, focuses it, it is held', async () => {
    const user = userEvent.setup();
    function Grab({
      off,
      target,
    }: {
      readonly off: boolean;
      readonly target: RefObject<HTMLButtonElement | null>;
    }) {
      useLayoutEffect(() => {
        if (off) target.current?.focus();
      }, [off, target]);
      return null;
    }
    function Page({ off }: { readonly off: boolean }) {
      const ref = useRef<HTMLButtonElement>(null);
      return (
        <>
          <Button ref={ref} disabled={off}>
            Delete
          </Button>
          <Grab off={off} target={ref} />
          <Button>Next</Button>
        </>
      );
    }
    const view = render(<Page off={false} />);
    const button = screen.getByRole('button', { name: 'Delete' });
    const expectNoNativeWrite = watchNativeDisabled(button);
    view.rerender(<Page off />);
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();

    await user.tab();
    expect(button).toHaveAttribute('disabled');
  });

  it('turned off while in flight and focused after that, it is held when the flight ends', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    const page = (off: boolean, pending: boolean) => (
      <>
        <Button disabled={off} pending={pending} pendingLabel="Exporting" onClick={onClick}>
          Export
        </Button>
        <Button>Next</Button>
      </>
    );
    const view = render(page(false, false));
    const button = screen.getByRole('button', { name: 'Export' });
    await user.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    view.rerender(page(false, true));
    await user.tab();
    view.rerender(page(true, true));
    await user.tab({ shift: true });
    expect(button).toHaveFocus();
    const expectNoNativeWrite = watchNativeDisabled(button);

    view.rerender(page(true, false));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(button).not.toHaveAttribute('disabled');
    expectNoNativeWrite();
    await user.keyboard('{Enter}');
    expect(onClick).toHaveBeenCalledTimes(1);

    await user.tab();
    expect(screen.getByRole('button', { name: 'Next' })).toHaveFocus();
    expect(button).toHaveAttribute('disabled');
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('turned off and in flight in one commit, left and back, it is held when the flight ends', async () => {
    const user = userEvent.setup();
    const page = (off: boolean, pending: boolean) => (
      <>
        <Button disabled={off} pending={pending} pendingLabel="Saving">
          Save
        </Button>
        <Button>Next</Button>
      </>
    );
    const view = render(page(false, false));
    const button = screen.getByRole('button', { name: 'Save' });
    await user.click(button);
    view.rerender(page(true, true));
    await user.tab();
    await user.tab({ shift: true });
    expect(button).toHaveFocus();
    const expectNoNativeWrite = watchNativeDisabled(button);

    view.rerender(page(true, false));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();
  });

  it("turned off while the caller holds it and focused after that, it is held when the caller's hold ends", async () => {
    const user = userEvent.setup();
    const page = (off: boolean, held: boolean) => (
      <>
        <Button disabled={off} aria-disabled={held}>
          Upload
        </Button>
        <Button>Next</Button>
      </>
    );
    const view = render(page(false, true));
    const button = screen.getByRole('button', { name: 'Upload' });
    view.rerender(page(true, true));
    await user.tab();
    expect(button).toHaveFocus();
    const expectNoNativeWrite = watchNativeDisabled(button);

    view.rerender(page(true, false));
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();

    await user.tab();
    expect(button).toBeDisabled();
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it.each([
    ['aria-disabled', { 'aria-disabled': true }],
    ['pending', { pending: true }],
  ])('turned off under %s and focused with no event told, it is held when that ends', (_, hold) => {
    const page = (off: boolean, held: boolean) => (
      <Button disabled={off} pendingLabel="Saving" {...(held ? hold : {})}>
        Save
      </Button>
    );
    const view = render(page(false, true));
    const button = screen.getByRole('button');
    view.rerender(page(true, true));
    focusUntold(button);
    const expectNoNativeWrite = watchNativeDisabled(button);

    view.rerender(page(true, false));
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();
  });

  it('turned off while in flight without the focus, it is natively disabled when the flight ends', () => {
    const page = (off: boolean, pending: boolean) => (
      <Button disabled={off} pending={pending} pendingLabel="Saving">
        Save
      </Button>
    );
    const view = render(page(false, true));
    const button = screen.getByRole('button', { name: 'Saving…' });
    view.rerender(page(true, true));
    expect(button).not.toHaveAttribute('disabled');
    view.rerender(page(true, false));
    expect(button).toHaveAttribute('disabled');
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('mounted off, turned on and focused, it is held when it is turned off again', () => {
    const view = render(<Button disabled>Save</Button>);
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toHaveAttribute('disabled');
    view.rerender(<Button>Save</Button>);
    button.focus();
    const expectNoNativeWrite = watchNativeDisabled(button);

    view.rerender(<Button disabled>Save</Button>);
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expectNoNativeWrite();
  });

  it('turned off without the focus it is natively disabled at once', () => {
    const view = render(<Button>Delete</Button>);
    view.rerender(<Button disabled>Delete</Button>);
    const button = screen.getByRole('button', { name: 'Delete' });
    expect(button).toHaveAttribute('disabled');
    expect(button).not.toHaveAttribute('aria-disabled');
  });

  it('in flight announces its word once through a hidden status beside the button, not inside it', () => {
    render(
      <Button pending pendingLabel="Saving">
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Saving…' });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent(/^Saving…$/);
    expect(status).toHaveClass('tai-visually-hidden');
    expect(button.contains(status)).toBe(false);
    expect(status.parentElement).toBe(button.parentElement);
  });

  it('in flight sends nothing on Enter in its form', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: { preventDefault: () => void }) => {
      event.preventDefault();
    });
    const form = (pending: boolean) => (
      <form onSubmit={onSubmit}>
        <input aria-label="Name" />
        <Button type="submit" pending={pending} pendingLabel="Saving">
          Save
        </Button>
      </form>
    );
    const view = render(form(true));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), 'a{Enter}');
    expect(onSubmit).not.toHaveBeenCalled();

    view.rerender(form(false));
    await user.type(screen.getByRole('textbox', { name: 'Name' }), '{Enter}');
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('in flight wins over disabled: focusable, aria-disabled, announced', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled pending pendingLabel="Saving">
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Saving…' });
    expect(button).toBeEnabled();
    expect(button).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('status')).toHaveTextContent(/^Saving…$/);
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('at rest reads its own label, whatever its pending label, and announces nothing', () => {
    render(
      <Button pending={false} pendingLabel="Saving">
        Save
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Save' });
    expect(button).toBeEnabled();
    expect(button).not.toHaveAttribute('aria-disabled');
    expect(screen.getByRole('status')).toBeEmptyDOMElement();
  });

  it('holds its status region before the write, so going in flight is a change within it', () => {
    const button = (pending: boolean) => (
      <Button pending={pending} pendingLabel="Saving">
        Save
      </Button>
    );
    const view = render(button(false));
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();

    view.rerender(button(true));
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent(/^Saving…$/);

    view.rerender(button(false));
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toBeEmptyDOMElement();
  });

  it('with no pending label holds no status region', () => {
    render(<Button>Run</Button>);
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('ActionButton, painted by its className alone, holds the same status region from its first render', () => {
    const button = (pending: boolean) => (
      <ActionButton className="tai-link" pending={pending} pendingLabel="Unsharing">
        Unshare
      </ActionButton>
    );
    const view = render(button(false));
    expect(screen.getByRole('button', { name: 'Unshare' })).toHaveAttribute('class', 'tai-link');
    const status = screen.getByRole('status');
    expect(status).toBeEmptyDOMElement();

    view.rerender(button(true));
    expect(screen.getByRole('button', { name: 'Unsharing…' })).toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(screen.getByRole('status')).toBe(status);
    expect(status).toHaveTextContent(/^Unsharing…$/);
  });

  it('refuses to render in flight with no pending label', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Button pending>Save</Button>)).toThrow(/pendingLabel/);
  });

  it('does not fire onClick when disabled', async () => {
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button onClick={onClick} disabled>
        Run
      </Button>,
    );
    const button = screen.getByRole('button', { name: 'Run' });
    expect(button).toBeDisabled();
    await user.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it('defaults to the secondary variant and maps each variant to its class', () => {
    const { unmount } = render(<Button>Run</Button>);
    expect(screen.getByRole('button', { name: 'Run' })).toHaveClass('tai-btn', 'tai-btn-secondary');
    unmount();

    const variants = [
      ['primary', 'tai-btn-primary'],
      ['secondary', 'tai-btn-secondary'],
      ['ghost', 'tai-btn-ghost'],
      ['danger', 'tai-btn-danger'],
    ] as const;
    for (const [variant, expected] of variants) {
      const view = render(<Button variant={variant}>Run</Button>);
      expect(screen.getByRole('button', { name: 'Run' })).toHaveClass('tai-btn', expected);
      view.unmount();
    }
  });

  it("appends the caller's className after the variant class", () => {
    render(<Button className="tai-mono">Run</Button>);
    expect(screen.getByRole('button', { name: 'Run' })).toHaveAttribute(
      'class',
      'tai-btn tai-btn-secondary tai-mono',
    );
  });

  it('keeps its accessible name and wears the primary variant class', () => {
    render(<Button variant="primary">Run</Button>);
    const button = screen.getByRole('button', { name: 'Run' });
    expect(button).toHaveAccessibleName('Run');
    expect(button).toHaveClass('tai-btn-primary');
  });
});

describe('Button link variant', () => {
  it('renders a relative href as a plain in-app anchor', () => {
    render(<Button href="/tools">Tools</Button>);
    const link = screen.getByRole('link', { name: 'Tools' });
    expect(link).toHaveAttribute('href', '/tools');
    expect(link).not.toHaveAttribute('target');
    expect(link).not.toHaveAttribute('rel');
    expect(link).toHaveClass('tai-btn', 'tai-btn-secondary');
  });

  it('renders an absolute http(s) href as a new-tab anchor', () => {
    render(
      <Button href="https://example.com" variant="primary">
        Docs
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'Docs' });
    expect(link).toHaveAttribute('href', 'https://example.com/');
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer external');
    expect(link).toHaveClass('tai-btn-primary');
  });

  it('NEUTRALIZES a non-http(s) scheme — no anchor, no href', () => {
    render(<Button href="javascript:alert(1)">Click me</Button>);
    expect(screen.queryByRole('link')).toBeNull();
    const blocked = screen.getByText('Click me');
    expect(blocked.tagName).not.toBe('A');
    expect(blocked).not.toHaveAttribute('href');
    expect(blocked).toHaveAttribute('data-neutralized', 'true');
    expect(blocked).toHaveAttribute('aria-disabled', 'true');
  });

  it('NEUTRALIZES a protocol-relative href, which is cross-origin, not in-app', () => {
    render(<Button href="//evil.example">Go</Button>);
    expect(screen.queryByRole('link')).toBeNull();
    expect(screen.getByText('Go')).toHaveAttribute('data-neutralized', 'true');
  });
});

describe('ErrorState', () => {
  it('has role=alert and calls onRetry', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ErrorState message="it broke" onRetry={onRetry} />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('it broke');
    expect(alert).toHaveClass('tai-error-state');
    await user.click(screen.getByRole('button', { name: 'Retry' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('pairs its title with an icon so the state is never color alone', () => {
    const { container } = render(<ErrorState message="it broke" />);
    const title = container.querySelector('.tai-error-state-title');
    expect(title).not.toBeNull();
    expect(title?.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('button', { name: 'Retry' })).toBeNull();
  });

  it('wears the ERROR mark, not the warning one', () => {
    // The mark vocabulary: the crossed circle is a failure, the triangle is a
    // warning. Both `.tai-error-state` panels in the SDK must carry the same one
    // — two marks on one class state two different severities for one state.
    const { container } = render(<ErrorState message="it broke" />);
    const mark = container.querySelector('.tai-error-state-title svg');
    const error = render(<XCircleIcon />).container.querySelector('svg');
    const warning = render(<AlertTriangleIcon />).container.querySelector('svg');

    expect(mark?.innerHTML).toBe(error?.innerHTML);
    expect(mark?.innerHTML).not.toBe(warning?.innerHTML);
  });

  it('speaks with one voice: the headline is the surface, not a caller choice', () => {
    // The mark, the ground and `role="alert"` all say the system failed, so a
    // caller-supplied headline could only ever contradict three things it does not
    // reach. A server's considered NO takes a warn surface instead — the warn
    // ground `.tai-warn-state`, or `role="status"` with a warn `Badge` as
    // `verdict.tsx` does — rather than this fixed error headline.
    render(<ErrorState message="Your role cannot delete scopes." />);
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Something went wrong');
    expect(alert).toHaveTextContent('Your role cannot delete scopes.');
  });

  it('that leaves while its Retry holds focus puts the reader back at its container', async () => {
    const host = (shown: boolean) => (
      <section aria-label="content">
        {shown ? <ErrorState message="it broke" onRetry={vi.fn()} /> : null}
        <p>after</p>
      </section>
    );
    const { rerender } = render(host(true));
    screen.getByRole('button', { name: 'Retry' }).focus();
    rerender(host(false));
    const container = screen.getByRole('region', { name: 'content' });
    await waitFor(() => {
      expect(container).toHaveFocus();
    });
    expect(container).toHaveAttribute('tabindex', '-1');
    container.blur();
    expect(container).not.toHaveAttribute('tabindex');
  });

  it('that leaves while focus is elsewhere leaves focus where it is', () => {
    const host = (shown: boolean) => (
      <section aria-label="content">
        {shown ? <ErrorState message="it broke" onRetry={vi.fn()} /> : null}
        <button type="button">elsewhere</button>
      </section>
    );
    const { rerender } = render(host(true));
    screen.getByRole('button', { name: 'elsewhere' }).focus();
    rerender(host(false));
    expect(screen.getByRole('button', { name: 'elsewhere' })).toHaveFocus();
    expect(screen.getByRole('region', { name: 'content' })).not.toHaveAttribute('tabindex');
  });
});

describe('status/loading primitives', () => {
  it('EmptyState renders its title with role=status', () => {
    render(<EmptyState title="Nothing here" description="Add one" />);
    const status = screen.getByRole('status');
    expect(status).toHaveClass('tai-empty-state');
    expect(status).toHaveTextContent('Nothing here');
    expect(status).toHaveTextContent('Add one');
    expect(screen.getByText('Nothing here')).toHaveClass('tai-empty-state-title');
  });

  it('EmptyState renders the action slot after the description', () => {
    render(
      <EmptyState
        title="No tools"
        description="Add one to get started."
        action={<Button variant="primary">Add tool</Button>}
      />,
    );
    const status = screen.getByRole('status');
    const action = screen.getByRole('button', { name: 'Add tool' });
    expect(status).toContainElement(action);
    const description = screen.getByText('Add one to get started.');
    expect(
      description.compareDocumentPosition(action) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('Spinner exposes an accessible label', () => {
    render(<Spinner label="Loading tools" />);
    const spinner = screen.getByRole('status', { name: 'Loading tools' });
    expect(spinner).toBeInTheDocument();
    expect(spinner).toHaveClass('tai-spinner');
  });

  it('Card renders its children and Skeleton is decorative (aria-hidden)', () => {
    render(
      <Card>
        <span>card body</span>
      </Card>,
    );
    expect(screen.getByText('card body')).toBeInTheDocument();

    const { container } = render(<Skeleton />);
    const skeleton = container.querySelector('[aria-hidden="true"]');
    expect(skeleton).not.toBeNull();
    expect(skeleton).toHaveClass('tai-skeleton');
  });

  it('Card lifts only when it opts in', () => {
    const flat = render(<Card>flat</Card>);
    const staticCard = flat.container.querySelector('.tai-card');
    expect(staticCard).not.toBeNull();
    expect(staticCard).not.toHaveClass('tai-card-interactive');
    flat.unmount();

    const lifted = render(
      <Card interactive className="tai-stack">
        lifts
      </Card>,
    );
    expect(lifted.container.querySelector('.tai-card')).toHaveClass(
      'tai-card-interactive',
      'tai-stack',
    );
  });

  it('Card renders its children inside the card class', () => {
    const { container } = render(
      <Card>
        <span>card body</span>
      </Card>,
    );
    expect(screen.getByText('card body')).toBeInTheDocument();
    expect(container.querySelector('.tai-card')).not.toBeNull();
  });

  it('Card forwards a consumer ref to its own element', () => {
    // A ref a component accepts and drops is worse than one it refuses: React 19
    // warns about neither, so the consumer's measurement silently reads null.
    const ref = createRef<HTMLDivElement>();
    render(<Card ref={ref}>card body</Card>);
    expect(ref.current).not.toBeNull();
    expect(ref.current).toHaveClass('tai-card');
  });

  it.each([
    ['Skeleton', <Skeleton key="s" className="mine" />, 'tai-skeleton'],
    ['EmptyState', <EmptyState key="e" title="none" className="mine" />, 'tai-empty-state'],
    ['ErrorState', <ErrorState key="r" message="broke" className="mine" />, 'tai-error-state'],
    ['Spinner', <Spinner key="p" className="mine" />, 'tai-spinner'],
  ])('%s appends the caller class to its own, as Card does', (_name, element, own) => {
    // The four siblings took no `className` at all while `Card` took one, so a
    // caller could position a card and nothing else. Merging, never replacing:
    // the surface can not lose its paint by being positioned.
    const { container } = render(element);
    expect(container.querySelector(`.${own}`)).toHaveClass(own, 'mine');
  });
});

describe('Button link normalization', () => {
  // The URL parser deletes ASCII tab/LF/CR before parsing, and for a scheme that
  // matches the document's, the authority-less spelling is a PATH. Both make the
  // raw string a different URL from the one the browser resolves, which is why
  // the check and the anchor must both read the normalized form.
  it.each([
    ['/\t/evil.com'],
    ['/\n/evil.com'],
    ['/\r/evil.com'],
    ['//evil.com'],
    ['/\\evil.com'],
    ['https:/evil.com'],
    ['https:evil.com'],
    ['javascript:alert(1)'],
    ['JAVASCRIPT:alert(1)'],
    ['java\tscript:alert(1)'],
    ['vbscript:x'],
    ['blob:https://a/b'],
    ['page.html'],
  ])('neutralizes %j instead of rendering a live anchor', (href) => {
    const { container } = render(<Button href={href}>go</Button>);
    expect(container.querySelector('a')).toBeNull();
    expect(container.querySelector('[data-neutralized="true"]')).not.toBeNull();
  });

  it('keeps a neutralized icon-only link nameable', () => {
    render(
      <Button href="javascript:alert(1)" aria-label="Open docs" id="docs-link">
        <svg />
      </Button>,
    );
    // The name is TEXT, not `aria-label`: ARIA prohibits both naming attributes
    // on the `generic` role a bare <span> maps to, so a platform that honours
    // the prohibition computes no name from them at all — and an assertion that
    // read the attribute back would stay green while the name did not exist.
    const blocked = screen.getByText(/Open docs/);
    expect(blocked.textContent).toBe(
      'Open docs. This link was blocked because it is neither an in-app reference nor an http(s) URL.',
    );
    expect(blocked).toHaveClass('tai-visually-hidden');
    const neutralized = blocked.parentElement;
    expect(neutralized).toHaveAttribute('id', 'docs-link');
    expect(neutralized).toHaveAttribute('data-neutralized', 'true');
    expect(neutralized).not.toHaveAttribute('aria-label');
    // Still not announced as a link, because it is not one.
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('announces a named blocked link once, not twice', () => {
    // `aria-label` REPLACES the content as the name on the live anchor, so the
    // neutralized form has to do the same: rendering the caller's name as hidden
    // text beside visible children that already say it reads the name twice.
    render(
      <Button href="javascript:alert(1)" aria-label="Open docs">
        Open docs
      </Button>,
    );
    const neutralized = screen.getByText(/Open docs\./).parentElement;
    expect(neutralized).toHaveAttribute('data-neutralized', 'true');
    expect(neutralized?.textContent).toBe(
      'Open docsOpen docs. This link was blocked because it is neither an in-app reference nor an http(s) URL.',
    );
    // Only ONE of those two "Open docs" is in the accessibility tree.
    const visible = screen.getByText('Open docs');
    expect(visible.closest('[aria-hidden="true"]')).not.toBeNull();
  });

  it('carries the blocked reason alone when the caller named nothing', () => {
    render(
      <Button href="javascript:alert(1)">
        <svg />
      </Button>,
    );
    expect(
      screen.getByText(
        'This link was blocked because it is neither an in-app reference nor an http(s) URL.',
      ),
    ).toHaveClass('tai-visually-hidden');
  });

  it('renders the normalized absolute URL it validated', () => {
    render(<Button href={'  https://example.com/a\tb  '}>go</Button>);
    const anchor = screen.getByRole('link', { name: 'go' });
    expect(anchor).toHaveAttribute('href', 'https://example.com/ab');
    expect(anchor).toHaveAttribute('rel', 'noopener noreferrer external');
  });

  it('pins rel on an internal link a caller opens in a new tab', () => {
    render(
      <Button href="/tools" target="_blank">
        go
      </Button>,
    );
    expect(screen.getByRole('link', { name: 'go' })).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it("a caller cannot drop the external branch's rel or retarget it", () => {
    // REVERSE TABNABBING. `rel`/`target` are settable on the published surface
    // (`LinkButtonProps extends AnchorHTMLAttributes`), and the hardening is
    // carried entirely by JSX property ORDER: `{...rest}` is spread FIRST and
    // these two are written after it. Move the spread below them and this exact
    // call renders a cross-origin `_blank` with a live `window.opener` on the
    // operator's authenticated tab — with nothing else in the suite reddening.
    render(
      <Button href="https://evil.example" rel="opener" target="_self">
        go
      </Button>,
    );
    const link = screen.getByRole('link', { name: 'go' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer external');
    expect(link).toHaveAttribute('target', '_blank');
  });

  it("a blocked link does not forward the caller's click handler", async () => {
    // The blocked branch passes only `id` and `aria-label` to the neutralized
    // span — deliberately, and pinned here because forwarding `rest` instead
    // would fire the caller's handler on a reference the UI simultaneously
    // claims was blocked.
    const user = userEvent.setup();
    const onClick = vi.fn();
    render(
      <Button href="javascript:alert(1)" onClick={onClick}>
        go
      </Button>,
    );
    await user.click(screen.getByText(/go/));
    expect(onClick).not.toHaveBeenCalled();
  });

  it('a blocked link drops the navigation props too, not just the handler', () => {
    // `target`/`rel` describe a navigation that is not happening. Spreading the
    // rest of the anchor props onto the span would ship them on an element with
    // no href, which reads as a link the browser merely failed to open.
    render(
      <Button href="javascript:alert(1)" target="_blank" rel="opener" title="Open it">
        go
      </Button>,
    );

    const blocked = screen.getByText(/go/).closest('[data-neutralized="true"]');
    expect(blocked).not.toBeNull();
    expect(blocked).not.toHaveAttribute('target');
    expect(blocked).not.toHaveAttribute('rel');
    // The `title` the span DOES carry is the blocked reason, never the caller's.
    expect(blocked).toHaveAttribute(
      'title',
      'This link was blocked because it is neither an in-app reference nor an http(s) URL.',
    );
  });

  it('the action form of Button forwards a consumer ref to its own button', () => {
    // The LINK form declares none: its blocked branch renders a span and no
    // anchor, so a `Ref<HTMLAnchorElement>` would be filled on two renderings
    // of three and silently null on the one the safety check produces.
    const ref = createRef<HTMLButtonElement>();
    render(
      <Button type="button" ref={ref}>
        go
      </Button>,
    );
    expect(ref.current).toBe(screen.getByRole('button', { name: 'go' }));
  });

  it.each([['#top'], ['#/agents'], ['?tab=logs'], ['?/x'], ['#//evil.example'], ['./a'], ['../a']])(
    'renders the in-app reference form %j as a live anchor',
    (href) => {
      // The five spellings this module's docblock says "stay in-app". `#/agents`
      // is a hash route, the commonest client-routed form there is. `?/x` and
      // `#//evil.example` are the two forms the docblock's own argument turns on:
      // a query-only or fragment-only reference cannot carry an authority, so
      // neither can leave the origin, and both belong on the live side.
      render(<Button href={href}>go</Button>);
      expect(screen.getByRole('link', { name: 'go' })).toHaveAttribute('href', href);
    },
  );
});
