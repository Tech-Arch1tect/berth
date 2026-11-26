import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

import { FileUploadModal } from './FileUploadModal';
import type { DirectoryStats } from '../../../../api/generated/models';

afterEach(cleanup);

const stats = (mode: string): DirectoryStats =>
  ({
    path: 'site',
    most_common_mode: mode,
    most_common_owner: 33,
    most_common_group: 34,
  }) as DirectoryStats;

function Harness({
  onUpload,
  getDirectoryStats,
}: {
  onUpload: (file: File, path: string, options?: object) => Promise<void>;
  getDirectoryStats?: (path?: string) => Promise<DirectoryStats>;
}) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <>
      <button onClick={() => setIsOpen(true)}>Open upload</button>
      <FileUploadModal
        isOpen={isOpen}
        targetDirectory="site"
        onClose={() => setIsOpen(false)}
        onUpload={onUpload}
        getDirectoryStats={getDirectoryStats}
      />
    </>
  );
}

const open = async () =>
  act(async () => fireEvent.click(screen.getByRole('button', { name: 'Open upload' })));
const pick = (...names: string[]) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: names.map((name) => new File(['x'], name)) } });
};
const upload = async (count: number) =>
  act(async () =>
    fireEvent.click(
      screen.getByRole('button', { name: `Upload ${count} file${count === 1 ? '' : 's'}` })
    )
  );
const toggleAdvanced = () =>
  fireEvent.click(screen.getByRole('button', { name: 'Permissions & Ownership' }));
const modeInput = () => screen.getByPlaceholderText('644') as HTMLInputElement;

describe('FileUploadModal', () => {
  it('uploads into the directory with permissions and ownership taken from it', async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    const getDirectoryStats = vi.fn().mockResolvedValue(stats('755'));
    render(<Harness onUpload={onUpload} getDirectoryStats={getDirectoryStats} />);
    await open();
    expect(getDirectoryStats).toHaveBeenCalledWith('site');
    pick('index.html', 'app.js');
    await upload(2);
    expect(onUpload).toHaveBeenNthCalledWith(1, expect.any(File), 'site/index.html', {
      mode: '644',
      owner_id: 33,
      group_id: 34,
    });
    expect(onUpload).toHaveBeenNthCalledWith(2, expect.any(File), 'site/app.js', {
      mode: '644',
      owner_id: 33,
      group_id: 34,
    });
    expect(screen.queryByRole('button', { name: /^Upload \d/ })).toBeNull();
  });

  it('falls back to 644 when the directory cannot be inspected', async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    render(
      <Harness
        onUpload={onUpload}
        getDirectoryStats={vi.fn().mockRejectedValue(new Error('denied'))}
      />
    );
    await open();
    pick('index.html');
    await upload(1);
    expect(onUpload).toHaveBeenCalledWith(expect.any(File), 'site/index.html', { mode: '644' });
  });

  it('uses 644 when no directory inspection is available', async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    render(<Harness onUpload={onUpload} />);
    await open();
    pick('index.html');
    await upload(1);
    expect(onUpload).toHaveBeenCalledWith(expect.any(File), 'site/index.html', { mode: '644' });
  });

  it('collapses permissions and reloads the directory defaults when reopened', async () => {
    render(
      <Harness onUpload={vi.fn()} getDirectoryStats={vi.fn().mockResolvedValue(stats('640'))} />
    );
    await open();
    toggleAdvanced();
    expect(modeInput().value).toBe('640');
    fireEvent.change(modeInput(), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await open();
    expect(screen.queryByPlaceholderText('644')).toBeNull();
    toggleAdvanced();
    expect(modeInput().value).toBe('640');
  });

  it('keeps chosen files after cancelling and clears them after a successful upload', async () => {
    const onUpload = vi.fn().mockResolvedValue(undefined);
    render(<Harness onUpload={onUpload} />);
    await open();
    pick('index.html');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await open();
    expect(screen.getByText('index.html')).toBeTruthy();
    await upload(1);
    await open();
    expect(screen.queryByText('index.html')).toBeNull();
  });
});
