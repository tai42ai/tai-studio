import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { useOpenDialog } from './useOpenDialog';

interface Dialog {
  readonly kind: 'first' | 'second';
}

function renderDialogs() {
  return renderHook(() => useOpenDialog<Dialog>());
}

describe('useOpenDialog — the one open dialog', () => {
  it('holds no dialog until one opens', () => {
    const { result } = renderDialogs();
    expect(result.current.dialog).toBeNull();
  });

  it('gives each open its own key, an open over an open dialog included', () => {
    const { result } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    act(() => {
      result.current.open(first);
    });
    const firstKey = result.current.key;
    act(() => {
      result.current.open({ kind: 'first' });
    });
    expect(result.current.dialog).not.toBe(first);
    expect(result.current.key).not.toBe(firstKey);
  });

  it('closes the dialog it names where it is still the one open', () => {
    const { result } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    act(() => {
      result.current.open(first);
    });
    let closed = false;
    act(() => {
      closed = result.current.close(first);
    });
    expect(closed).toBe(true);
    expect(result.current.dialog).toBeNull();
  });

  it('leaves the dialog opened since where a close names a replaced one', () => {
    const { result } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    const second: Dialog = { kind: 'second' };
    act(() => {
      result.current.open(first);
      result.current.open(second);
    });
    let closed = true;
    act(() => {
      closed = result.current.close(first);
    });
    expect(closed).toBe(false);
    expect(result.current.dialog).toBe(second);
  });
});

describe('useOpenDialog — the seat of a failure', () => {
  it('holds a failure back while its dialog is the one open', () => {
    const { result } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    const onFailed = vi.fn();
    act(() => {
      result.current.open(first);
    });
    result.current.failureOfDialogAct(first, onFailed)('refused');
    expect(onFailed).not.toHaveBeenCalled();
  });

  it('gives the view a failure once its dialog closed', () => {
    const { result } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    const onFailed = vi.fn();
    act(() => {
      result.current.open(first);
    });
    const failed = result.current.failureOfDialogAct(first, onFailed);
    act(() => {
      result.current.close(first);
    });
    failed('refused');
    expect(onFailed).toHaveBeenCalledWith('refused');
  });

  it('gives the view a failure once its dialog was replaced', () => {
    const { result } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    const onFailed = vi.fn();
    act(() => {
      result.current.open(first);
    });
    const failed = result.current.failureOfDialogAct(first, onFailed);
    act(() => {
      result.current.open({ kind: 'second' });
    });
    failed('refused');
    expect(onFailed).toHaveBeenCalledWith('refused');
  });

  it('gives the view a failure once its dialog left with the view', () => {
    const { result, unmount } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    const onFailed = vi.fn();
    act(() => {
      result.current.open(first);
    });
    const failed = result.current.failureOfDialogAct(first, onFailed);
    unmount();
    failed('refused');
    expect(onFailed).toHaveBeenCalledWith('refused');
  });

  it("passes an act's done end through, whatever became of its dialog", () => {
    const { result } = renderDialogs();
    const first: Dialog = { kind: 'first' };
    const onDone = vi.fn();
    const onFailed = vi.fn();
    act(() => {
      result.current.open(first);
    });
    const end = result.current.endOfDialogAct(first, { onDone, onFailed });
    end.onDone('went through');
    end.onFailed('refused');
    expect(onDone).toHaveBeenCalledWith('went through');
    expect(onFailed).not.toHaveBeenCalled();
    act(() => {
      result.current.close(first);
    });
    end.onFailed('refused');
    expect(onFailed).toHaveBeenCalledWith('refused');
  });
});
