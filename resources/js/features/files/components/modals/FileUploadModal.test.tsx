import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';

import { FileUploadModal } from './FileUploadModal';
import { useFileManager } from '../../hooks/useFileManager';
import {
  renderWithApi,
  serverError,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';

vi.mock('../../../operations/hooks/useOperations', () => ({
  useOperations: () => ({ startOperation: vi.fn() }),
}));

afterEach(cleanup);

const FILES = '/api/v1/servers/1/stacks/web/files';
const LIST = `GET ${FILES}?filePath=site`;
const STATS = `GET ${FILES}/stats?filePath=site`;
const UPLOAD = `POST ${FILES}/upload`;

const listing = (...entries: { name: string; is_directory?: boolean }[]) => ({
  body: { success: true, data: { path: 'site', entries } },
});
const stats = (mode: string) => ({
  body: {
    success: true,
    data: { path: 'site', most_common_mode: mode, most_common_owner: 0, most_common_group: 34 },
  },
});

function Page() {
  const fm = useFileManager({ serverid: 1, stackname: 'web', canRead: true, canWrite: true });
  return (
    <>
      <button onClick={() => fm.handleFileOperation('upload', undefined, 'site')}>
        Open upload
      </button>
      <FileUploadModal
        isOpen={fm.isUploadModalOpen}
        targetDirectory={fm.targetDirectory}
        onClose={fm.closeUploadModal}
        onUpload={fm.handleFileUpload}
        listDirectory={fm.listDirectory}
        getDirectoryStats={fm.getDirectoryStats}
      />
    </>
  );
}

const start = async (routes: ApiRoutes = {}) => {
  const api = renderWithApi(<Page />, {
    [LIST]: listing(),
    [STATS]: stats('755'),
    [UPLOAD]: {},
    ...routes,
  });
  await open();
  await waitFor(() => expect(modeInput().value).not.toBe(''));
  return {
    ...api,
    uploads: () =>
      api.sent('POST').map(({ url, body }) => {
        expect(url).toBe(`${FILES}/upload`);
        const { file, ...fields } = body as { file: File };
        return { name: file.name, ...fields };
      }),
  };
};
const open = async () => {
  fireEvent.click(screen.getByRole('button', { name: 'Open upload' }));
  fireEvent.click(screen.getByRole('button', { name: 'Permissions & Ownership' }));
};
const pick = (...names: string[]) => {
  const input = document.querySelector('input[type="file"]') as HTMLInputElement;
  fireEvent.change(input, { target: { files: names.map((name) => new File(['x'], name)) } });
};
const upload = () => fireEvent.click(screen.getByRole('button', { name: /^Upload \d/ }));
const modeInput = () => screen.getByPlaceholderText('644') as HTMLInputElement;
const closed = () =>
  waitFor(() => expect(screen.queryByRole('button', { name: /^Upload/ })).toBeNull());
const fromDirectory = { mode: '644', owner_id: '0', group_id: '34' };

describe('FileUploadModal', () => {
  it('uploads new files in one request each, with permissions taken from the directory', async () => {
    const { uploads } = await start();
    await waitFor(() => expect(screen.getAllByPlaceholderText('1000')).toHaveLength(2));
    await waitFor(() => expect(screen.getByDisplayValue('34')).toBeTruthy());
    pick('index.html', 'app.js');
    upload();
    await closed();
    expect(uploads()).toEqual([
      { name: 'index.html', filePath: 'site/index.html', create_only: 'true', ...fromDirectory },
      { name: 'app.js', filePath: 'site/app.js', create_only: 'true', ...fromDirectory },
    ]);
  });

  it('falls back to 644 when the directory cannot be inspected', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const { uploads } = await start({ [STATS]: serverError(500, 'denied') });
    pick('index.html');
    upload();
    await closed();
    expect(uploads()).toEqual([
      { name: 'index.html', filePath: 'site/index.html', create_only: 'true', mode: '644' },
    ]);
  });

  it('asks before replacing and lets replaced files keep their permissions', async () => {
    const { uploads } = await start({ [LIST]: listing({ name: '.env' }, { name: 'other.txt' }) });
    await waitFor(() => expect(screen.getByDisplayValue('34')).toBeTruthy());
    pick('.env', 'new.txt');
    upload();
    const question = await screen.findByRole('dialog', { name: 'Replace .env?' });
    expect(uploads()).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Replace' }));
    await closed();
    expect(uploads()).toEqual([
      { name: '.env', filePath: 'site/.env' },
      { name: 'new.txt', filePath: 'site/new.txt', create_only: 'true', ...fromDirectory },
    ]);
  });

  it('applies only the fields changed by the user to a replaced file', async () => {
    const { uploads } = await start({ [LIST]: listing({ name: '.env' }) });
    await waitFor(() => expect(screen.getByDisplayValue('34')).toBeTruthy());
    fireEvent.change(modeInput(), { target: { value: '600' } });
    pick('.env');
    upload();
    fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
    await closed();
    expect(uploads()).toEqual([{ name: '.env', filePath: 'site/.env', mode: '600' }]);
  });

  it('uploads nothing when replacing is cancelled and keeps the selection', async () => {
    const { uploads } = await start({ [LIST]: listing({ name: 'a.txt' }, { name: 'b.txt' }) });
    pick('a.txt', 'b.txt', 'c.txt');
    upload();
    const question = await screen.findByRole('dialog', { name: 'Replace 2 files?' });
    expect(question.textContent).toContain('a.txt, b.txt');
    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Replace 2 files?' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Upload 3 files' })).toBeTruthy();
    expect(uploads()).toEqual([]);
  });

  it('refuses to replace a folder', async () => {
    const { uploads } = await start({ [LIST]: listing({ name: 'data', is_directory: true }) });
    pick('data', 'new.txt');
    upload();
    expect((await screen.findByRole('alert')).textContent).toContain('data is a folder');
    expect(uploads()).toEqual([]);
  });

  it('uploads nothing when the directory cannot be checked', async () => {
    const { uploads } = await start({ [LIST]: serverError(500, 'agent is offline') });
    pick('a.txt');
    upload();
    expect((await screen.findByRole('alert')).textContent).toContain('agent is offline');
    expect(uploads()).toEqual([]);
  });

  it('shows why a file failed and keeps only the files still to upload', async () => {
    let attempts = 0;
    const { uploads } = await start({
      [UPLOAD]: () => (++attempts === 2 ? serverError(400, 'no space left on device') : {}),
    });
    pick('a.txt', 'b.txt', 'c.txt');
    upload();
    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain('b.txt');
    expect(alert.textContent).toContain('no space left on device');
    expect(screen.queryByText('a.txt')).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Upload 2 files' }));
    await closed();
    expect(uploads().map((request) => request.name)).toEqual(['a.txt', 'b.txt', 'b.txt', 'c.txt']);
  });

  it('collapses permissions and reloads the directory defaults when reopened', async () => {
    await start({ [STATS]: stats('640') });
    await waitFor(() => expect(modeInput().value).toBe('640'));
    fireEvent.change(modeInput(), { target: { value: '600' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    fireEvent.click(screen.getByRole('button', { name: 'Open upload' }));
    expect(screen.queryByPlaceholderText('644')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Permissions & Ownership' }));
    await waitFor(() => expect(modeInput().value).toBe('640'));
  });

  it('keeps chosen files after cancelling and clears them after a successful upload', async () => {
    await start();
    pick('index.html');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await open();
    expect(screen.getByText('index.html')).toBeTruthy();
    upload();
    await closed();
    await open();
    expect(screen.queryByText('index.html')).toBeNull();
  });
});
