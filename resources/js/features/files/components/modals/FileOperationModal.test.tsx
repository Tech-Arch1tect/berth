import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { FileOperationModal } from './FileOperationModal';
import type { DirectoryStats, FileEntry } from '../../../../api/generated/models';
import type { FileOperation } from '../../types';

afterEach(cleanup);

const report: FileEntry = {
  name: 'report.txt',
  path: 'docs/report.txt',
  is_directory: false,
  size: 3,
  mode: '-rw-r--r--',
  mod_time: '2026-11-01T10:00:00Z',
} as FileEntry;

const stats = (mode: string): DirectoryStats =>
  ({
    path: 'docs',
    most_common_mode: mode,
    most_common_owner: 1000,
    most_common_group: 1001,
  }) as DirectoryStats;

function Harness({
  onConfirm,
  getDirectoryStats,
}: {
  onConfirm: (data: unknown) => Promise<void>;
  getDirectoryStats?: (path?: string) => Promise<DirectoryStats>;
}) {
  const [operation, setOperation] = useState<FileOperation | null>(null);
  return (
    <>
      {(['mkdir', 'create', 'rename', 'copy', 'delete'] as FileOperation[]).map((op) => (
        <button key={op} onClick={() => setOperation(op)}>{`Open ${op}`}</button>
      ))}
      <FileOperationModal
        isOpen={operation !== null}
        operation={operation}
        selectedFile={report}
        targetDirectory="docs"
        onClose={() => setOperation(null)}
        onConfirm={onConfirm}
        getDirectoryStats={getDirectoryStats}
      />
    </>
  );
}

const openOp = async (op: string) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name: `Open ${op}` })));
const field = (placeholder: string) => screen.getByPlaceholderText(placeholder) as HTMLInputElement;
const confirm = async (name: string) =>
  act(async () => fireEvent.click(screen.getByRole('button', { name })));

describe('FileOperationModal', () => {
  it('creates a directory with permissions derived from the directory, adding execute bits', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    const getDirectoryStats = vi.fn().mockResolvedValue(stats('640'));
    render(<Harness onConfirm={onConfirm} getDirectoryStats={getDirectoryStats} />);
    await openOp('mkdir');
    expect(getDirectoryStats).toHaveBeenCalledWith('docs');
    fireEvent.change(field('my-directory'), { target: { value: 'assets' } });
    await confirm('Create Directory');
    expect(onConfirm).toHaveBeenCalledWith({
      path: 'docs/assets',
      create_only: true,
      mode: '750',
      owner_id: 1000,
      group_id: 1001,
    });
  });

  it('creates a file with 644 when the directory is mostly 755', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(
      <Harness onConfirm={onConfirm} getDirectoryStats={vi.fn().mockResolvedValue(stats('755'))} />
    );
    await openOp('create');
    fireEvent.change(field('my-file.txt'), { target: { value: 'notes.md' } });
    await confirm('Create File');
    expect(onConfirm).toHaveBeenCalledWith({
      path: 'docs/notes.md',
      content: '',
      encoding: 'utf-8',
      create_only: true,
      mode: '644',
      owner_id: 1000,
      group_id: 1001,
    });
  });

  it('falls back to basic permissions when the directory cannot be inspected', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(
      <Harness
        onConfirm={onConfirm}
        getDirectoryStats={vi.fn().mockRejectedValue(new Error('denied'))}
      />
    );
    await openOp('mkdir');
    fireEvent.change(field('my-directory'), { target: { value: 'assets' } });
    await confirm('Create Directory');
    expect(onConfirm).toHaveBeenCalledWith({
      path: 'docs/assets',
      create_only: true,
      mode: '755',
    });
  });

  it('uses basic permissions when no directory inspection is available', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<Harness onConfirm={onConfirm} />);
    await openOp('create');
    fireEvent.change(field('my-file.txt'), { target: { value: 'notes.md' } });
    await confirm('Create File');
    expect(onConfirm).toHaveBeenCalledWith({
      path: 'docs/notes.md',
      content: '',
      encoding: 'utf-8',
      create_only: true,
      mode: '644',
    });
  });

  it('starts with an empty name and collapsed permissions each time it is opened', async () => {
    render(
      <Harness onConfirm={vi.fn()} getDirectoryStats={vi.fn().mockResolvedValue(stats('755'))} />
    );
    await openOp('mkdir');
    fireEvent.change(field('my-directory'), { target: { value: 'draft' } });
    fireEvent.click(screen.getByRole('button', { name: 'Permissions & Ownership' }));
    expect(field('755')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openOp('mkdir');
    expect(field('my-directory').value).toBe('');
    expect(screen.queryByPlaceholderText('755')).toBeNull();
  });

  it('prefills rename with the file name and renames within its directory', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<Harness onConfirm={onConfirm} />);
    await openOp('rename');
    expect(field('New name').value).toBe('report.txt');
    fireEvent.change(field('New name'), { target: { value: 'summary.txt' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openOp('rename');
    expect(field('New name').value).toBe('report.txt');
    fireEvent.change(field('New name'), { target: { value: 'summary.txt' } });
    await confirm('Rename');
    expect(onConfirm).toHaveBeenCalledWith({
      old_path: 'docs/report.txt',
      new_path: 'docs/summary.txt',
    });
  });

  it('copies beside the source using the default name when none is given', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<Harness onConfirm={onConfirm} />);
    await openOp('copy');
    expect(field('New name').value).toBe('docs/report.txt');
    expect(field('report.txt_copy').value).toBe('');
    await confirm('Copy');
    expect(onConfirm).toHaveBeenCalledWith({
      source_path: 'docs/report.txt',
      target_path: 'docs/report.txt_copy',
    });
  });

  it('does not carry rename or copy text into a new directory name', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<Harness onConfirm={onConfirm} />);
    await openOp('rename');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await openOp('mkdir');
    expect(field('my-directory').value).toBe('');
  });

  it('deletes the selected file', async () => {
    const onConfirm = vi.fn().mockResolvedValue(undefined);
    render(<Harness onConfirm={onConfirm} />);
    await openOp('delete');
    await confirm('Delete');
    expect(onConfirm).toHaveBeenCalledWith({ path: 'docs/report.txt' });
  });
});
