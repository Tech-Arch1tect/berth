import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { ApiError } from '../../../api/client';
import { CreateStackModal } from './CreateStackModal';

afterEach(cleanup);

function Harness({ onConfirm }: { onConfirm: (name: string) => Promise<void> }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button onClick={() => setIsOpen(true)}>Open</button>
      <CreateStackModal isOpen={isOpen} onClose={() => setIsOpen(false)} onConfirm={onConfirm} />
    </>
  );
}

const nameInput = () => screen.getByLabelText('Stack Name') as HTMLInputElement;
const open = () => fireEvent.click(screen.getByRole('button', { name: 'Open' }));
const typeName = (value: string) => fireEvent.change(nameInput(), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Create Stack' }));

describe('CreateStackModal', () => {
  it('starts empty again after being cancelled', () => {
    render(<Harness onConfirm={vi.fn()} />);
    open();
    typeName('draft');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByLabelText('Stack Name')).toBeNull();
    open();
    expect(nameInput().value).toBe('');
  });

  it('drops a validation error when reopened', () => {
    render(<Harness onConfirm={vi.fn()} />);
    open();
    typeName('-bad');
    submit();
    expect(screen.getByText(/must start with a letter or number/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    open();
    expect(screen.queryByText(/must start with a letter or number/)).toBeNull();
    expect(nameInput().value).toBe('');
  });

  it('shows a failed create, then starts clean when reopened', async () => {
    const onConfirm = vi
      .fn()
      .mockRejectedValue(new ApiError(409, { error: { message: 'stack already exists' } }));
    render(<Harness onConfirm={onConfirm} />);
    open();
    typeName('web');
    await act(async () => submit());
    expect(onConfirm).toHaveBeenCalledWith('web');
    expect(screen.getByText('stack already exists')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Create Stack' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    open();
    expect(screen.queryByText('stack already exists')).toBeNull();
    expect(nameInput().value).toBe('');
  });

  it('closes after a successful create and is empty next time', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<Harness onConfirm={onConfirm} />);
    open();
    typeName('web');
    await act(async () => submit());
    expect(onConfirm).toHaveBeenCalledWith('web');
    expect(screen.queryByLabelText('Stack Name')).toBeNull();
    open();
    expect(nameInput().value).toBe('');
  });

  it('is usable when reopened while an earlier create is still pending', async () => {
    let finish: () => void = () => undefined;
    const onConfirm = vi.fn(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<Harness onConfirm={onConfirm} />);
    open();
    typeName('web');
    await act(async () => submit());
    expect(screen.getByRole('button', { name: 'Creating...' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));
    open();
    expect(nameInput().disabled).toBe(false);
    expect(nameInput().value).toBe('');
    await act(async () => finish());
  });
});
