import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { RenameServiceDialog } from './RenameServiceDialog';
import type { ComposeServiceConfig } from '../../types';

afterEach(cleanup);

const services: Record<string, ComposeServiceConfig> = {
  web: {} as ComposeServiceConfig,
  db: {} as ComposeServiceConfig,
};

function Harness({ onRename }: { onRename: (oldName: string, newName: string) => Promise<void> }) {
  const [isOpen, setIsOpen] = useState(false);
  const [serviceName, setServiceName] = useState('web');
  return (
    <>
      <button
        onClick={() => {
          setServiceName('web');
          setIsOpen(true);
        }}
      >
        Rename web
      </button>
      <button
        onClick={() => {
          setServiceName('db');
          setIsOpen(true);
        }}
      >
        Rename db
      </button>
      <RenameServiceDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        onRename={onRename}
        serviceName={serviceName}
        services={services}
      />
    </>
  );
}

const nameInput = () => screen.getByPlaceholderText('my-service') as HTMLInputElement;
const openFor = (name: string) =>
  fireEvent.click(screen.getByRole('button', { name: `Rename ${name}` }));
const typeName = (value: string) => fireEvent.change(nameInput(), { target: { value } });
const submit = () => fireEvent.click(screen.getByRole('button', { name: 'Rename Service' }));

describe('RenameServiceDialog', () => {
  it('prefills the current name again after an edit is cancelled', () => {
    render(<Harness onRename={vi.fn()} />);
    openFor('web');
    expect(nameInput().value).toBe('web');
    typeName('frontend');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByPlaceholderText('my-service')).toBeNull();
    openFor('web');
    expect(nameInput().value).toBe('web');
  });

  it('drops a validation error when closed and reopened', () => {
    render(<Harness onRename={vi.fn()} />);
    openFor('web');
    typeName('db');
    submit();
    expect(screen.getByText('A service with this name already exists')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Close modal' }));
    openFor('web');
    expect(screen.queryByText('A service with this name already exists')).toBeNull();
    expect(nameInput().value).toBe('web');
  });

  it('prefills the newly selected service when reopened for another one', () => {
    render(<Harness onRename={vi.fn()} />);
    openFor('web');
    typeName('frontend');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    openFor('db');
    expect(nameInput().value).toBe('db');
  });

  it('renames and closes, then prefills the current name next time', async () => {
    const onRename = vi.fn().mockResolvedValue(undefined);
    render(<Harness onRename={onRename} />);
    openFor('web');
    typeName('frontend');
    await act(async () => submit());
    expect(onRename).toHaveBeenCalledWith('web', 'frontend');
    expect(screen.queryByPlaceholderText('my-service')).toBeNull();
    openFor('web');
    expect(nameInput().value).toBe('web');
  });

  it('shows a failed rename and starts clean when reopened', async () => {
    const onRename = vi.fn().mockRejectedValue(new Error('rename refused'));
    render(<Harness onRename={onRename} />);
    openFor('web');
    typeName('frontend');
    await act(async () => submit());
    expect(screen.getByText('rename refused')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Rename Service' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    openFor('web');
    expect(screen.queryByText('rename refused')).toBeNull();
    expect(nameInput().value).toBe('web');
  });
});
