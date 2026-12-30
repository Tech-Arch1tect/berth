import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { FileEntry } from '../../../../api/generated/models';
import { ServerStackProvider } from '../../../../shared/contexts/ServerStackContext';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRoutes,
} from '../../../../shared/testing/renderWithApi';
import { showToast } from '../../../../shared/utils/toast';
import { FileManager } from '../FileManager';

const startOperation = vi.fn();
vi.mock('@tanstack/react-router', () => ({ useBlocker: () => ({ status: 'idle' }) }));
vi.mock('../../../operations/hooks/useOperations', () => ({
  useOperations: () => ({ startOperation }),
}));
vi.mock('../editor/MonacoEditor', () => ({ MonacoEditor: () => null }));

const FILES = '/api/v1/servers/1/stacks/web/files';
const list = (path: string) => `GET ${FILES}${path && `?filePath=${encodeURIComponent(path)}`}`;
const stats = (path: string) => `GET ${FILES}/stats?filePath=${encodeURIComponent(path)}`;

const entry = (path: string, change: Partial<FileEntry> = {}): FileEntry => ({
  name: path.split('/').pop() ?? path,
  path,
  size: 3,
  is_directory: false,
  mod_time: '2026-01-01T00:00:00Z',
  mode: '-rw-r--r--',
  owner_id: 0,
  group_id: 34,
  ...change,
});
const folder = (path: string) => entry(path, { is_directory: true, mode: 'drwxr-x---' });
const listing = (...entries: FileEntry[]): ApiReply => ({
  body: { success: true, data: { path: '', entries } },
});
const usual = (mode: string): ApiReply => ({
  body: {
    success: true,
    data: { path: '', most_common_mode: mode, most_common_owner: 0, most_common_group: 34 },
  },
});

let toasts: string[];

beforeEach(() => {
  toasts = [];
  startOperation.mockReset().mockResolvedValue(undefined);
  vi.spyOn(showToast, 'error').mockImplementation((message) => String(toasts.push(message)));
  vi.spyOn(showToast, 'success').mockImplementation(() => '');
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const dialog = () => within(screen.getByRole('dialog'));
const pressIn = (name: string | RegExp) => fireEvent.click(dialog().getByRole('button', { name }));
const field = (name: string) => dialog().getByLabelText(name) as HTMLInputElement;
const type = (name: string, value: string) => fireEvent.change(field(name), { target: { value } });
const enter = () => fireEvent.submit(document.querySelector('[role=dialog] form') as HTMLElement);
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
const problem = async () => (await dialog().findByRole('alert')).textContent;
const menu = (name: string, item: string) => {
  press(`Actions for ${name}`);
  fireEvent.click(screen.getByRole('menuitem', { name: item }));
};
const enabled = (name: string | RegExp) =>
  !(dialog().getByRole('button', { name }) as HTMLButtonElement).disabled;

async function openFiles(routes: ApiRoutes = {}) {
  const api = renderWithApi(
    <ServerStackProvider serverId={1} stackName="web">
      <FileManager canRead canWrite />
    </ServerStackProvider>,
    {
      [list('')]: listing(folder('site'), entry('notes.txt'), entry('backup.tar.gz')),
      [list('site')]: listing(folder('site/css'), entry('site/app.txt')),
      [list('site/css')]: listing(),
      [stats('.')]: usual('755'),
      [stats('site')]: usual('640'),
      ...Object.fromEntries(
        ['write', 'mkdir', 'rename', 'copy', 'chmod', 'chown', 'upload'].map((route) => [
          `POST ${FILES}/${route}`,
          {},
        ])
      ),
      [`DELETE ${FILES}/delete`]: {},
      ...routes,
    }
  );
  await screen.findByRole('button', { name: 'Actions for notes.txt' });
  return { ...api, posted: () => api.sent('POST').map(({ url, body }) => [url, body]) };
}
const showAttributes = async () => {
  pressIn('Permissions and owner');
  await waitFor(() => expect(field('Group ID').value).toBe('34'));
};

describe('menus', () => {
  const items = (name: string) => {
    press(`Actions for ${name}`);
    const labels = screen.getAllByRole('menuitem').map((item) => item.textContent);
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' });
    return labels;
  };

  it('offer extracting only for archives the agent can open', async () => {
    const yes = ['a.zip', 'a.tar', 'a.tar.gz', 'a.tgz', 'A.ZIP'];
    const no = ['a.gz', 'a.7z', 'a.rar', 'a.bz2', 'a.tar.xz', 'zip', 'notes.txt'];
    await openFiles({ [list('')]: listing(...[...yes, ...no].map((name) => entry(name))) });
    expect([...yes, ...no].filter((name) => items(name).includes('Extract Archive'))).toEqual(yes);
  });

  it('offer duplicating and copying the path of a folder', async () => {
    const { posted } = await openFiles();
    expect(items('site')).toEqual([
      ...['New File', 'New Folder', 'Upload', 'Rename', 'Move to...', 'Duplicate', 'Copy Path'],
      ...['Permissions', 'Ownership', 'Create Archive', 'Delete'],
    ]);
    menu('site', 'Duplicate');
    pressIn('Duplicate');
    await closed();
    expect(posted()[0][1]).toEqual({ source_path: 'site', target_path: 'site_copy' });
  });

  it('never claim a copied path the browser refused', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    await openFiles();
    menu('notes.txt', 'Copy Path');
    await waitFor(() => expect(toasts).toHaveLength(1));
    expect(showToast.success).not.toHaveBeenCalled();
  });

  it('leave changes greyed out without write access', async () => {
    renderWithApi(
      <ServerStackProvider serverId={1} stackName="web">
        <FileManager canRead canWrite={false} />
      </ServerStackProvider>,
      { [list('')]: listing(entry('notes.txt')) }
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Actions for notes.txt' }));
    const usable = screen
      .getAllByRole('menuitem')
      .filter((item) => !(item as HTMLButtonElement).disabled)
      .map((item) => item.textContent);
    expect(usable).toEqual(['Open', 'Copy Path', 'Download']);
  });
});

describe('creating', () => {
  it('a file takes over the usual permissions of its folder and is sent on Enter', async () => {
    const { posted } = await openFiles();
    menu('site', 'New File');
    await showAttributes();
    type('Name', 'index.html');
    enter();
    await closed();
    expect(posted()).toEqual([
      [
        `${FILES}/write`,
        {
          path: 'site/index.html',
          content: '',
          encoding: 'utf-8',
          create_only: true,
          mode: '640',
          owner_id: 0,
          group_id: 34,
        },
      ],
    ]);
  });

  it('a file is not executable where 755 is usual', async () => {
    await openFiles();
    press('File');
    await showAttributes();
    expect(field('Permissions').value).toBe('644');
  });

  it('a folder can be opened by everyone who may read it', async () => {
    const { posted } = await openFiles();
    menu('site', 'New Folder');
    await showAttributes();
    type('Name', 'img');
    pressIn('Create Folder');
    await closed();
    expect(posted()).toEqual([
      [
        `${FILES}/mkdir`,
        { path: 'site/img', create_only: true, mode: '750', owner_id: 0, group_id: 34 },
      ],
    ]);
  });

  it('falls back to plain defaults when the folder cannot be inspected', async () => {
    const { posted } = await openFiles({ [stats('.')]: serverError(500, 'denied') });
    press('File');
    type('Name', 'a.txt');
    pressIn('Create File');
    await closed();
    expect(posted()[0][1]).toEqual({
      path: 'a.txt',
      content: '',
      encoding: 'utf-8',
      create_only: true,
      mode: '644',
    });
  });

  it('shows why it was refused and keeps what was typed', async () => {
    await openFiles({ [`POST ${FILES}/write`]: serverError(400, 'notes.txt already exists') });
    press('File');
    type('Name', 'notes.txt');
    enter();
    expect(await problem()).toContain('notes.txt already exists');
    expect(field('Name').value).toBe('notes.txt');
    expect(toasts).toEqual([]);
  });

  it('refuses permissions that are not three octal digits', async () => {
    const { posted } = await openFiles();
    press('File');
    await showAttributes();
    type('Name', 'a.txt');
    type('Permissions', '89');
    expect(enabled('Create File')).toBe(false);
    enter();
    expect(posted()).toEqual([]);
  });

  it('starts empty each time', async () => {
    await openFiles();
    press('File');
    type('Name', 'draft');
    pressIn('Cancel');
    press('Folder');
    expect(field('Name').value).toBe('');
  });
});

describe('renaming and duplicating', () => {
  it('renames on Enter', async () => {
    const { posted } = await openFiles();
    menu('notes.txt', 'Rename');
    expect(field('New name').value).toBe('notes.txt');
    type('New name', 'todo.txt');
    enter();
    await closed();
    expect(posted()).toEqual([
      [`${FILES}/rename`, { old_path: 'notes.txt', new_path: 'todo.txt' }],
    ]);
  });

  it('does not move a file by renaming it', async () => {
    const { posted } = await openFiles();
    menu('notes.txt', 'Rename');
    type('New name', 'site/notes.txt');
    expect(dialog().getByText(/Move to/)).toBeTruthy();
    enter();
    expect(enabled('Rename')).toBe(false);
    expect(posted()).toEqual([]);
  });

  it('duplicates beside the original', async () => {
    const { posted } = await openFiles();
    fireEvent.click(screen.getByTitle('site'));
    await screen.findByTitle('app.txt');
    menu('app.txt', 'Duplicate');
    expect(field('New name').value).toBe('app.txt_copy');
    pressIn('Duplicate');
    await closed();
    expect(posted()).toEqual([
      [`${FILES}/copy`, { source_path: 'site/app.txt', target_path: 'site/app.txt_copy' }],
    ]);
  });
});

describe('moving', () => {
  it('picks a folder by browsing', async () => {
    const { posted } = await openFiles();
    menu('notes.txt', 'Move to...');
    expect(enabled('Move here')).toBe(false);
    pressIn('site');
    fireEvent.click(await dialog().findByRole('button', { name: 'css' }));
    expect(await dialog().findByText('No folders in here')).toBeTruthy();
    pressIn('Up to /site');
    await dialog().findByRole('button', { name: 'css' });
    pressIn('Move here');
    await closed();
    expect(posted()).toEqual([
      [`${FILES}/rename`, { old_path: 'notes.txt', new_path: 'site/notes.txt' }],
    ]);
  });

  it('moves up to the top folder', async () => {
    const { posted } = await openFiles();
    fireEvent.click(screen.getByTitle('site'));
    await screen.findByTitle('css');
    menu('css', 'Move to...');
    pressIn('Up to /');
    pressIn('Move here');
    await closed();
    expect(posted()[0][1]).toEqual({ old_path: 'site/css', new_path: 'css' });
  });

  it('never offers a folder as its own destination', async () => {
    await openFiles();
    menu('site', 'Move to...');
    expect(await dialog().findByText('No folders in here')).toBeTruthy();
  });

  it('refuses a folder that cannot be loaded and shows why', async () => {
    await openFiles({ [list('site')]: serverError(500, 'permission denied') });
    menu('notes.txt', 'Move to...');
    pressIn('site');
    expect(await problem()).toContain('permission denied');
    expect(enabled('Move here')).toBe(false);
  });

  it('shows why a move was refused and stays open', async () => {
    await openFiles({ [`POST ${FILES}/rename`]: serverError(400, 'destination already exists') });
    menu('notes.txt', 'Move to...');
    pressIn('site');
    await dialog().findByRole('button', { name: 'css' });
    pressIn('Move here');
    expect(await problem()).toContain('destination already exists');
  });
});

describe('permissions and owner', () => {
  it('keeps the digits and the checkboxes in step', async () => {
    const { posted } = await openFiles();
    menu('site', 'Permissions');
    const box = (name: string) => dialog().getByRole('checkbox', { name }) as HTMLInputElement;
    expect(field('Permissions').value).toBe('750');
    fireEvent.click(box('Others: Read'));
    expect(field('Permissions').value).toBe('754');
    type('Permissions', '640');
    expect(box('Owner: Execute').checked).toBe(false);
    expect(box('Group: Read').checked).toBe(true);
    expect(box('Group: Write').checked).toBe(false);
    fireEvent.click(box('Apply recursively'));
    enter();
    await closed();
    expect(posted()).toEqual([[`${FILES}/chmod`, { path: 'site', mode: '640', recursive: true }]]);
  });

  it('changes the owner to root and keeps the group when it is left empty', async () => {
    const { posted } = await openFiles();
    menu('notes.txt', 'Ownership');
    expect(field('Group ID').value).toBe('34');
    type('Owner ID', '0');
    type('Group ID', '');
    enter();
    await closed();
    expect(posted()).toEqual([
      [`${FILES}/chown`, { path: 'notes.txt', owner_id: 0, recursive: false }],
    ]);
  });
});

describe('deleting', () => {
  it('names the folder and says why it failed', async () => {
    const { sent } = await openFiles({
      [`DELETE ${FILES}/delete`]: serverError(500, 'device is busy'),
    });
    menu('site', 'Delete');
    expect(screen.getByRole('dialog').textContent).toContain('site and everything in it');
    pressIn('Delete');
    await waitFor(() => expect(toasts).toEqual(['device is busy']));
    expect(sent('DELETE')[0].body).toEqual({ path: 'site' });
  });
});

describe('archives', () => {
  const options = () => startOperation.mock.calls[0][0];

  it('packs the chosen folder without what is left out', async () => {
    await openFiles();
    menu('site', 'Create Archive');
    fireEvent.change(dialog().getByLabelText('Format'), { target: { value: 'zip' } });
    expect(field('Save as').value).toBe('archive.zip');
    type('Leave out', '*.log, .git, ');
    pressIn('Create Archive');
    await closed();
    expect(options()).toEqual({
      command: 'create-archive',
      services: [],
      options: [
        ...['--format', 'zip', '--output', 'archive.zip', '--include', 'site'],
        ...['--exclude', '*.log', '--exclude', '.git'],
      ],
    });
  });

  it('packs only the listed paths', async () => {
    await openFiles();
    menu('site', 'Create Archive');
    type('Only include', 'notes.txt, site/css');
    enter();
    await closed();
    expect(options().options).toEqual([
      ...['--format', 'tar.gz', '--output', 'archive.tar.gz'],
      ...['--include', 'notes.txt', '--include', 'site/css'],
      ...['--compression', 'gzip'],
    ]);
  });

  it('extracts beside the archive', async () => {
    await openFiles();
    menu('backup.tar.gz', 'Extract Archive');
    expect(field('Extract to').value).toBe('extracted/');
    fireEvent.click(dialog().getByLabelText('Overwrite existing files'));
    pressIn('Extract Archive');
    await closed();
    expect(options()).toEqual({
      command: 'extract-archive',
      services: [],
      options: [
        ...['--archive', 'backup.tar.gz', '--destination', 'extracted/'],
        ...['--overwrite', '--create-dirs'],
      ],
    });
  });

  it('stays open and says why when it cannot start', async () => {
    startOperation.mockRejectedValue(new Error('offline'));
    await openFiles();
    menu('backup.tar.gz', 'Extract Archive');
    pressIn('Extract Archive');
    expect(await problem()).toContain('The archive could not be extracted');
  });
});

describe('uploading', () => {
  const pick = (...names: string[]) =>
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLInputElement, {
      target: { files: names.map((name) => new File(['x'], name)) },
    });
  const usualHere = { mode: '640', owner_id: '0', group_id: '34' };
  const start = async (routes: ApiRoutes = {}) => {
    const api = await openFiles(routes);
    menu('site', 'Upload');
    await showAttributes();
    return {
      uploads: () =>
        api.sent('POST').map(({ url, body }) => {
          expect(url).toBe(`${FILES}/upload`);
          const { file, ...fields } = body as { file: File };
          return { name: file.name, ...fields };
        }),
    };
  };

  it('sends each new file in one request with the usual permissions of the folder', async () => {
    const { uploads } = await start();
    pick('index.html', 'app.js');
    pressIn('Upload 2 files');
    await closed();
    expect(uploads()).toEqual([
      { name: 'index.html', filePath: 'site/index.html', create_only: 'true', ...usualHere },
      { name: 'app.js', filePath: 'site/app.js', create_only: 'true', ...usualHere },
    ]);
  });

  it('asks before replacing and lets replaced files keep their permissions', async () => {
    const { uploads } = await start();
    pick('app.txt', 'new.txt');
    pressIn('Upload 2 files');
    const question = await screen.findByRole('dialog', { name: 'Replace app.txt?' });
    expect(uploads()).toEqual([]);
    fireEvent.click(within(question).getByRole('button', { name: 'Replace' }));
    await closed();
    expect(uploads()).toEqual([
      { name: 'app.txt', filePath: 'site/app.txt' },
      { name: 'new.txt', filePath: 'site/new.txt', create_only: 'true', ...usualHere },
    ]);
  });

  it('applies only the fields changed by the user to a replaced file', async () => {
    const { uploads } = await start();
    type('Permissions', '600');
    pick('app.txt');
    pressIn('Upload 1 file');
    fireEvent.click(await screen.findByRole('button', { name: 'Replace' }));
    await closed();
    expect(uploads()).toEqual([{ name: 'app.txt', filePath: 'site/app.txt', mode: '600' }]);
  });

  it('uploads nothing when replacing is cancelled and keeps the selection', async () => {
    const { uploads } = await start({
      [list('site')]: listing(entry('site/a.txt'), entry('site/b.txt')),
    });
    pick('a.txt', 'b.txt', 'c.txt');
    pressIn('Upload 3 files');
    const question = await screen.findByRole('dialog', { name: 'Replace 2 files?' });
    expect(question.textContent).toContain('a.txt, b.txt');
    fireEvent.click(within(question).getByRole('button', { name: 'Cancel' }));
    expect(enabled('Upload 3 files')).toBe(true);
    expect(uploads()).toEqual([]);
  });

  it('refuses to replace a folder', async () => {
    const { uploads } = await start();
    pick('css', 'new.txt');
    pressIn('Upload 2 files');
    expect(await problem()).toContain('css is a folder');
    expect(uploads()).toEqual([]);
  });

  it('uploads nothing when the folder cannot be checked', async () => {
    const { uploads } = await start({ [list('site')]: serverError(500, 'agent is offline') });
    pick('a.txt');
    pressIn('Upload 1 file');
    expect(await problem()).toContain('agent is offline');
    expect(uploads()).toEqual([]);
  });

  it('shows why a file failed and keeps only the files still to upload', async () => {
    let attempts = 0;
    const { uploads } = await start({
      [`POST ${FILES}/upload`]: () =>
        ++attempts === 2 ? serverError(400, 'no space left on device') : {},
    });
    pick('a.txt', 'b.txt', 'c.txt');
    pressIn('Upload 3 files');
    expect(await problem()).toContain('b.txt: no space left on device');
    expect(dialog().queryByText('a.txt')).toBeNull();
    pressIn('Upload 2 files');
    await closed();
    expect(uploads().map(({ name }) => name)).toEqual(['a.txt', 'b.txt', 'b.txt', 'c.txt']);
  });
});
