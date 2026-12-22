/** The file field: what it takes and when, and where the focus stands once its file is removed. */
import { act, fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

import { FormReadyScope, useFormReadiness } from './form-readiness';
import { SchemaForm } from './SchemaForm';
import type { JsonSchema } from './types';

const SCHEMA: JsonSchema = {
  type: 'object',
  properties: {
    avatar: { type: 'string', title: 'Avatar', format: 'data-url', contentMediaType: 'image/*' },
  },
};

const FIRST_READ = 'data:image/png;base64,Zmlyc3Q=';
const SECOND_READ = 'data:image/png;base64,c2Vjb25k';

function Host({
  initial = {},
  held = false,
  shown = true,
  onEmit,
}: {
  readonly initial?: unknown;
  readonly held?: boolean;
  readonly shown?: boolean;
  readonly onEmit?: (value: unknown) => void;
}) {
  const [value, setValue] = useState<unknown>(initial);
  const { ready, hold } = useFormReadiness();
  return (
    <FormReadyScope value={hold}>
      <fieldset disabled={held}>
        {shown ? (
          <SchemaForm
            schema={SCHEMA}
            value={value}
            onChange={(next) => {
              onEmit?.(next);
              setValue(next);
            }}
          />
        ) : null}
      </fieldset>
      <output data-testid="value">{JSON.stringify(value)}</output>
      <output data-testid="ready">{String(ready)}</output>
    </FormReadyScope>
  );
}

/** A `FileReader` whose read ends when the test says so. */
class HeldFileReader {
  static started: HeldFileReader[] = [];
  result: string | null = null;
  error: Error | null = null;
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;

  readAsDataURL(): void {
    HeldFileReader.started.push(this);
  }
}

function startedRead(index: number): HeldFileReader {
  const reader = HeldFileReader.started[index];
  if (reader === undefined) throw new Error(`Read ${String(index)} has not started.`);
  return reader;
}

async function endRead(index: number, result: string): Promise<void> {
  const reader = startedRead(index);
  await act(async () => {
    reader.result = result;
    reader.onload?.();
    await Promise.resolve();
  });
}

async function failRead(index: number, message: string): Promise<void> {
  const reader = startedRead(index);
  await act(async () => {
    reader.error = new Error(message);
    reader.onerror?.();
    await Promise.resolve();
  });
}

const image = (name: string) => new File(['x'], name, { type: 'image/png' });
const dropZone = () => screen.getByText(/^Drag & drop a file here/);
const dropFiles = (...names: string[]) =>
  fireEvent.drop(dropZone(), { dataTransfer: { files: names.map(image) } });
const dropFile = (name: string) => dropFiles(name);
const emitted = () => screen.getByTestId('value').textContent;
const ready = () => screen.getByTestId('ready').textContent;

/** The field's status region; the host's `<output>`s are status regions too. */
function readingStatus(): HTMLElement {
  const region = screen.getAllByRole('status').find((status) => status.tagName === 'SPAN');
  if (region === undefined) throw new Error('The field has no status region.');
  return region;
}

/** The effect the field gives a file dragged over it, and whether the browser's own is off. */
function dragOver(): { readonly dropEffect: string; readonly prevented: boolean } {
  const dataTransfer = { dropEffect: 'none', files: [] };
  const goesOn = fireEvent.dragOver(dropZone(), { dataTransfer });
  return { dropEffect: dataTransfer.dropEffect, prevented: !goesOn };
}

describe('the file field while a file is read', () => {
  beforeEach(() => {
    HeldFileReader.started = [];
    vi.stubGlobal('FileReader', HeldFileReader);
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
  });

  it('takes no drop in a disabled fieldset, and takes one once it is enabled', async () => {
    const { rerender } = render(<Host held />);
    expect(dropFile('a.png')).toBe(false);
    expect(HeldFileReader.started).toHaveLength(0);
    expect(dragOver()).toEqual({ dropEffect: 'none', prevented: true });

    rerender(<Host />);
    expect(dragOver()).toEqual({ dropEffect: 'copy', prevented: true });
    expect(dropFile('a.png')).toBe(false);
    await endRead(0, FIRST_READ);
    expect(emitted()).toBe(JSON.stringify({ avatar: FIRST_READ }));
  });

  it('holds its form not ready from the choice to the end of the read', async () => {
    render(<Host />);
    expect(ready()).toBe('true');
    dropFile('a.png');
    expect(ready()).toBe('false');
    await endRead(0, FIRST_READ);
    expect(ready()).toBe('true');
    expect(emitted()).toBe(JSON.stringify({ avatar: FIRST_READ }));
  });

  it('holds its form not ready until a read fails, then says why', async () => {
    render(<Host />);
    dropFile('a.png');
    expect(ready()).toBe('false');
    await failRead(0, 'the disk is gone');
    expect(ready()).toBe('true');
    expect(screen.getByText('the disk is gone')).toBeInTheDocument();
  });

  it('says which file it is reading, and shows it with a way out', async () => {
    render(<Host />);
    const status = readingStatus();
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();

    dropFile('a.png');
    expect(status).toHaveTextContent('Reading a.png…');
    expect(screen.getByText('a.png')).toBeInTheDocument();
    expect(screen.getByText('Reading…')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.getByRole('button', { name: 'Remove' })).toBeInTheDocument();

    await endRead(0, FIRST_READ);
    expect(readingStatus()).toBe(status);
    expect(status).toBeEmptyDOMElement();
    expect(screen.queryByText('Reading…')).toBeNull();
    expect(screen.getByRole('img', { name: 'a.png' })).toBeInTheDocument();
  });

  it('shows the new file over an earlier one, and the earlier one again when the read fails', async () => {
    render(<Host />);
    dropFile('first.png');
    await endRead(0, FIRST_READ);

    dropFile('second.png');
    expect(screen.getByText('second.png')).toBeInTheDocument();
    expect(screen.queryByRole('img')).toBeNull();

    await failRead(1, 'the disk is gone');
    expect(screen.getByRole('img', { name: 'first.png' })).toBeInTheDocument();
    expect(screen.queryByText('second.png')).toBeNull();
    expect(screen.getByRole('alert')).toHaveTextContent('the disk is gone');
    expect(emitted()).toBe(JSON.stringify({ avatar: FIRST_READ }));
  });

  it('takes none of two files dropped together, and says so', () => {
    render(<Host initial={{ avatar: FIRST_READ }} />);
    dropFiles('a.png', 'b.png');
    expect(HeldFileReader.started).toHaveLength(0);
    expect(ready()).toBe('true');
    expect(emitted()).toBe(JSON.stringify({ avatar: FIRST_READ }));
    expect(screen.getByRole('alert')).toHaveTextContent(
      'This field takes one file, and 2 were dropped. Drop one.',
    );
  });

  it.each([
    [
      'two files dropped together',
      () => {
        dropFiles('a.png', 'b.png');
        return Promise.resolve(0);
      },
    ],
    [
      'a failed read',
      async () => {
        dropFile('a.png');
        await failRead(0, 'the disk is gone');
        return 1;
      },
    ],
  ])('takes the error of %s away once the next read starts', async (_, raiseError) => {
    render(<Host />);
    const input = screen.getByLabelText('Avatar');
    const described = input.getAttribute('aria-describedby');
    const nextRead = await raiseError();
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(input).toHaveAccessibleDescription(screen.getByRole('alert').textContent);

    dropFile('next.png');
    expect(HeldFileReader.started).toHaveLength(nextRead + 1);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input).not.toHaveAttribute('aria-invalid', 'true');
    expect(input.getAttribute('aria-describedby')).toBe(described);
  });

  it('ends the read under way when two files are dropped together', async () => {
    render(<Host />);
    dropFile('a.png');
    dropFiles('b.png', 'c.png');
    expect(ready()).toBe('true');
    expect(readingStatus()).toBeEmptyDOMElement();
    await endRead(0, FIRST_READ);
    expect(emitted()).toBe(JSON.stringify({}));
  });

  it('keeps the newest of two files when the first read ends last', async () => {
    render(<Host />);
    dropFile('first.png');
    dropFile('second.png');
    await endRead(1, SECOND_READ);
    await endRead(0, FIRST_READ);
    expect(emitted()).toBe(JSON.stringify({ avatar: SECOND_READ }));
    expect(screen.getByRole('img', { name: 'second.png' })).toBeInTheDocument();
  });

  it('writes nothing from a read that Remove came after', async () => {
    const user = userEvent.setup();
    render(<Host initial={{ avatar: SECOND_READ }} />);
    dropFile('a.png');
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(ready()).toBe('true');
    const afterRemove = emitted();
    await endRead(0, FIRST_READ);
    expect(emitted()).toBe(afterRemove);
  });

  it('is freed by Remove over an empty field, and the late read writes nothing', async () => {
    const user = userEvent.setup();
    render(<Host />);
    dropFile('a.png');
    expect(ready()).toBe('false');
    await user.click(screen.getByRole('button', { name: 'Remove' }));
    expect(ready()).toBe('true');
    expect(screen.queryByText('a.png')).toBeNull();
    const afterRemove = emitted();
    await endRead(0, FIRST_READ);
    expect(emitted()).toBe(afterRemove);
  });

  it('writes nothing from a read that an accepted paste came after', async () => {
    render(<Host />);
    dropFile('a.png');
    fireEvent.change(screen.getByLabelText('Or paste a value'), { target: { value: 'pasted' } });
    expect(ready()).toBe('true');
    await failRead(0, 'the disk is gone');
    expect(emitted()).toBe(JSON.stringify({ avatar: 'pasted' }));
    expect(screen.queryByText('the disk is gone')).toBeNull();
  });

  it('writes nothing once the field has left', async () => {
    const onEmit = vi.fn();
    const { rerender } = render(<Host onEmit={onEmit} />);
    dropFile('a.png');
    rerender(<Host onEmit={onEmit} shown={false} />);
    await endRead(0, FIRST_READ);
    expect(onEmit).not.toHaveBeenCalled();
    expect(ready()).toBe('true');
  });
});

it('keeps the focus in the page once the file is removed', async () => {
  const user = userEvent.setup();
  render(<Host initial={{ avatar: FIRST_READ }} />);
  screen.getByRole('button', { name: 'Remove' }).focus();
  await user.keyboard('{Enter}');
  expect(screen.queryByRole('button', { name: 'Remove' })).toBeNull();
  expect(document.body).not.toHaveFocus();
});
