import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  Link,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
  useSearch,
} from '@tanstack/react-router';
import { ServerStackProvider } from '../../../shared/contexts/ServerStackContext';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRoutes,
} from '../../../shared/testing/renderWithApi';
import { showToast } from '../../../shared/utils/toast';
import type { FileEntry, WriteFileRequest } from '../../../api/generated/models';
import { FileManager } from './FileManager';

let finishOperation: (success: boolean, exitCode?: number) => void;
vi.mock('../../operations/hooks/useOperations', () => ({
  useOperations: (options: { onOperationComplete: typeof finishOperation }) => {
    finishOperation = options.onOperationComplete;
    return { startOperation: vi.fn() };
  },
}));
vi.mock('./editor/MonacoEditor', () => ({
  MonacoEditor: ({ value, onChange }: { value: string; onChange: (value: string) => void }) => (
    <textarea aria-label="Editor" value={value} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const FILES = '/api/v1/servers/1/stacks/web/files';
const LIST = `GET ${FILES}`;
const list = (path: string) => `${LIST}?filePath=${encodeURIComponent(path)}`;
const read = (path: string) => `GET ${FILES}/read?filePath=${encodeURIComponent(path)}`;

const file = (path: string, size = 3): FileEntry => ({
  name: path.split('/').pop() ?? path,
  path,
  size,
  is_directory: false,
  mod_time: '2026-01-01T00:00:00Z',
  mode: '-rw-r--r--',
  owner: '',
  group: '',
});
const folder = (path: string): FileEntry => ({ ...file(path), is_directory: true });
const listing = (...entries: FileEntry[]): ApiReply => ({
  body: { success: true, data: { path: '', entries } },
});
const content = (path: string, text = 'old'): ApiReply => ({
  body: { success: true, data: { path, content: text, size: text.length, encoding: 'utf-8' } },
});

let toasts: string[];

beforeEach(() => {
  toasts = [];
  vi.spyOn(showToast, 'error').mockImplementation((message) => String(toasts.push(message)));
  vi.spyOn(showToast, 'success').mockImplementation(() => '');
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  window.confirm = vi.fn(() => true);
  window.scrollTo = vi.fn();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function openFiles(routes: ApiRoutes = {}) {
  const root = createRootRoute({
    validateSearch: (search: { tab?: string }) => ({ tab: search.tab }),
    component: function Stack() {
      const { tab } = useSearch({ strict: false }) as { tab?: string };
      return (
        <ServerStackProvider serverId={1} stackName="web">
          <Link to="/" search={{ tab: 'logs' }}>
            Logs
          </Link>
          {tab === 'logs' ? <p>Log section</p> : <FileManager canRead canWrite />}
        </ServerStackProvider>
      );
    },
  });
  const router = createRouter({
    routeTree: root,
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  const api = renderWithApi(<RouterProvider router={router as never} />, {
    [LIST]: listing(folder('site'), file('notes.txt'), file('other.txt')),
    [list('site')]: listing(file('site/app.txt'), folder('site/site')),
    [read('notes.txt')]: content('notes.txt'),
    [read('other.txt')]: content('other.txt'),
    [read('site/app.txt')]: content('site/app.txt'),
    [`POST ${FILES}/write`]: {},
    [`POST ${FILES}/rename`]: {},
    [`DELETE ${FILES}/delete`]: {},
    ...routes,
  });
  await screen.findByRole('button', { name: 'Actions for notes.txt' });
  return api;
}

const actions = (name: string) => screen.getAllByRole('button', { name: `Actions for ${name}` });
const row = (name: string) => actions(name)[0].parentElement as HTMLElement;
const unsaved = () => !(screen.getByRole('button', { name: 'Save' }) as HTMLButtonElement).disabled;
const editor = () => screen.getByLabelText('Editor') as HTMLTextAreaElement;
const tab = (path: string) =>
  document.querySelector(`[data-tab-id="${path}"]`) as HTMLElement | null;
const tabs = () =>
  [...document.querySelectorAll('[data-tab-id] [title]:not(button)')].map((e) =>
    e.getAttribute('title')
  );
const type = (text: string) => fireEvent.change(editor(), { target: { value: text } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const inDialog = (name: string) => within(screen.getByRole('dialog', { name }));

async function open(path: string) {
  fireEvent.click(await screen.findByTitle(path.split('/').pop() as string));
  await waitFor(() => expect(tab(path)).toBeTruthy());
}
async function edit(path: string, text = 'edited') {
  await open(path);
  type(text);
}
const choose = (name: string) => fireEvent.click(screen.getByRole('menuitem', { name }));
const menu = (name: string, item: string) => {
  fireEvent.click(actions(name)[0]);
  choose(item);
};
const closeButton = (path: string) =>
  within(tab(path) as HTMLElement).getByRole('button', { name: 'Close' });

async function rename(name: string, to: string) {
  menu(name, 'Rename');
  fireEvent.change(screen.getByLabelText('New name'), { target: { value: to } });
  press('Rename');
  await waitFor(() => expect(screen.queryByLabelText('New name')).toBeNull());
}

describe('unsaved edits', () => {
  it('are kept when leaving for another section is refused', async () => {
    await openFiles();
    await edit('notes.txt');
    fireEvent.click(screen.getByRole('link', { name: 'Logs' }));
    const question = await screen.findByRole('dialog', { name: 'Unsaved changes' });
    expect(question.textContent).toContain('notes.txt');
    fireEvent.click(within(question).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(editor().value).toBe('edited');

    fireEvent.click(screen.getByRole('link', { name: 'Logs' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Discard changes' }));
    expect(await screen.findByText('Log section')).toBeTruthy();
  });

  it('do not hold up leaving when there are none', async () => {
    await openFiles();
    await open('notes.txt');
    fireEvent.click(screen.getByRole('link', { name: 'Logs' }));
    expect(await screen.findByText('Log section')).toBeTruthy();
  });

  it('are asked about before a tab closes', async () => {
    await openFiles();
    await edit('notes.txt');
    fireEvent.click(closeButton('notes.txt'));
    fireEvent.click(inDialog('Unsaved changes').getByRole('button', { name: 'Keep editing' }));
    expect(editor().value).toBe('edited');
    fireEvent.click(closeButton('notes.txt'));
    press('Discard changes');
    await waitFor(() => expect(tabs()).toEqual([]));
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it('are asked about only for the tabs being closed', async () => {
    await openFiles();
    await edit('notes.txt');
    await open('other.txt');
    fireEvent.contextMenu(screen.getAllByTitle('notes.txt').pop() as HTMLElement);
    choose('Close Others');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(tabs()).toEqual(['notes.txt']);
    expect(editor().value).toBe('edited');
  });

  it('typed during a save stay unsaved', async () => {
    let finishSave: (reply: ApiReply) => void = () => undefined;
    const { sent } = await openFiles({
      [`POST ${FILES}/write`]: () => new Promise<ApiReply>((resolve) => (finishSave = resolve)),
    });
    await edit('notes.txt', 'first');
    press('Save');
    await screen.findByText('Saving...');
    type('first and second');
    await act(async () => finishSave({}));
    await screen.findByRole('button', { name: 'Save' });
    expect(unsaved()).toBe(true);
    press('Save');
    await waitFor(() => expect(sent('POST')).toHaveLength(2));
    expect((sent('POST')[1].body as WriteFileRequest).content).toBe('first and second');
    await act(async () => finishSave({}));
    expect(unsaved()).toBe(false);
  });
});

describe('open tabs', () => {
  it('each have their own editor, so undo cannot bring in text from another file', async () => {
    await openFiles();
    await edit('notes.txt');
    const notesEditor = editor();
    await open('other.txt');
    expect(notesEditor.isConnected).toBe(false);
    expect(editor().value).toBe('old');
    fireEvent.click(tab('notes.txt')?.firstElementChild as HTMLElement);
    expect(editor().value).toBe('edited');
  });
  it('follow a renamed file with its edits', async () => {
    const { sent } = await openFiles();
    await edit('notes.txt');
    await rename('notes.txt', 'todo.txt');
    expect(tabs()).toEqual(['todo.txt']);
    expect(editor().value).toBe('edited');
    press('Save');
    await waitFor(() => expect(sent('POST')).toHaveLength(2));
    expect((sent('POST')[1].body as WriteFileRequest).path).toBe('todo.txt');
  });

  it('follow a renamed folder', async () => {
    await openFiles();
    fireEvent.click(row('site'));
    await edit('site/app.txt');
    await rename('site', 'public');
    expect(tabs()).toEqual(['public/app.txt']);
    expect(editor().value).toBe('edited');
  });

  it('follow a file moved into a folder', async () => {
    const { sent } = await openFiles();
    await edit('notes.txt');
    fireEvent.drop(row('site'), { dataTransfer: { getData: () => 'notes.txt' } });
    await waitFor(() => expect(tabs()).toEqual(['site/notes.txt']));
    expect(sent('POST')[0].body).toEqual({ old_path: 'notes.txt', new_path: 'site/notes.txt' });
  });

  it('keep their path when a rename is refused', async () => {
    await openFiles({ [`POST ${FILES}/rename`]: serverError(400, 'name is taken') });
    await open('notes.txt');
    fireEvent.drop(row('site'), { dataTransfer: { getData: () => 'notes.txt' } });
    await waitFor(() => expect(toasts).toEqual(['name is taken']));
    expect(tabs()).toEqual(['notes.txt']);
  });

  it('close when their folder is deleted, after naming the lost edits', async () => {
    await openFiles();
    fireEvent.click(row('site'));
    await edit('site/app.txt');
    await open('notes.txt');
    menu('site', 'Delete');
    expect(inDialog('Delete folder').getByText(/unsaved changes.*app\.txt/i)).toBeTruthy();
    fireEvent.click(inDialog('Delete folder').getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(tabs()).toEqual(['notes.txt']));
  });

  it('are not mentioned when deleting a file without edits', async () => {
    await openFiles();
    await edit('notes.txt');
    menu('other.txt', 'Delete');
    expect(screen.getByRole('dialog').textContent).not.toMatch(/unsaved/i);
  });
});

it('renames only the last part of a path', async () => {
  const { sent } = await openFiles();
  fireEvent.click(row('site'));
  await waitFor(() => expect(screen.getAllByTitle('site')).toHaveLength(2));
  fireEvent.click(actions('site')[1]);
  choose('Rename');
  fireEvent.change(screen.getByLabelText('New name'), { target: { value: 'public' } });
  press('Rename');
  await waitFor(() => expect(sent('POST')).toHaveLength(1));
  expect(sent('POST')[0].body).toEqual({ old_path: 'site/site', new_path: 'site/public' });
});

describe('files that are not text', () => {
  const openBinary = async (name: string, routes: ApiRoutes = {}) => {
    const api = await openFiles({
      [LIST]: listing(file('notes.txt'), file(name)),
      [read(name)]: {
        body: {
          success: true,
          data: { path: name, content: 'Y2Fm6Q==', size: 4, encoding: 'base64' },
        },
      },
      ...routes,
    });
    await open(name);
    return api;
  };

  it.each([
    ['old.txt', /not UTF-8 text/],
    ['report.pdf', /PDF documents cannot/],
    ['data.bin', /binary file/i],
  ])('%s explains why it is not shown and offers a download', async (name, reason) => {
    const { sent } = await openBinary(name, {
      [`GET ${FILES}/download?filePath=${name}&filename=${name}`]: serverError(400, 'gone'),
    });
    expect(screen.getByText(reason)).toBeTruthy();
    expect(screen.queryByLabelText('Editor')).toBeNull();
    expect(document.body.textContent).not.toContain('Y2Fm6Q==');
    expect(document.body.textContent).not.toMatch(/\d+ lines?/);
    expect(screen.queryByRole('button', { name: 'Save' })).toBeNull();
    press('Download');
    await waitFor(() => expect(toasts).toEqual(['gone']));
    expect(sent('GET').some(({ url }) => url.includes('/download'))).toBe(true);
  });

  it('shows an image, and says so when it is broken', async () => {
    await openBinary('photo.png');
    const image = screen.getByRole('img', { name: 'photo.png' }) as HTMLImageElement;
    expect(image.src).toBe('data:image/png;base64,Y2Fm6Q==');
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
    fireEvent.error(image);
    expect(screen.queryByRole('img', { name: 'photo.png' })).toBeNull();
    expect(screen.getByText(/image could not be displayed/i)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Download' })).toBeTruthy();
  });
});

it('shows the size and encoding of an open file once', async () => {
  await openFiles({
    [LIST]: listing(file('notes.txt', 77)),
    [read('notes.txt')]: content('notes.txt'),
  });
  await open('notes.txt');
  expect(screen.getAllByText('3 B')).toHaveLength(1);
  expect(screen.getAllByText(/^utf-8$/i)).toHaveLength(1);
  expect(screen.getByText('1 line')).toBeTruthy();
});

describe('errors', () => {
  it.each([
    ['Permissions', 'Change Permissions', 'chmod'],
    ['Ownership', 'Change Ownership', 'chown'],
  ])('show why %s could not be changed', async (item, title, route) => {
    await openFiles({
      [LIST]: listing({ ...file('notes.txt'), owner_id: 1000, group_id: 1000 }),
      [`POST ${FILES}/${route}`]: serverError(400, 'operation not permitted'),
    });
    menu('notes.txt', item);
    fireEvent.click(inDialog(title).getByRole('button', { name: title }));
    expect((await inDialog(title).findByRole('alert')).textContent).toBe('operation not permitted');
  });

  it('show why a save failed and keep the edits', async () => {
    await openFiles({ [`POST ${FILES}/write`]: serverError(500, 'no space left on device') });
    await edit('notes.txt');
    press('Save');
    await waitFor(() => expect(toasts).toEqual(['no space left on device']));
    await waitFor(() => expect(unsaved()).toBe(true));
  });

  it('show once why a file could not be opened', async () => {
    await openFiles({ [read('notes.txt')]: serverError(400, 'file too large') });
    fireEvent.click(row('notes.txt'));
    await waitFor(() => expect(toasts).toEqual(['file too large']));
  });

  it('show once why a file could not be downloaded', async () => {
    await openFiles({
      [`GET ${FILES}/download?filePath=notes.txt&filename=notes.txt`]: serverError(400, 'gone'),
    });
    menu('notes.txt', 'Download');
    await waitFor(() => expect(toasts).toEqual(['gone']));
  });

  it('show that a folder could not be loaded and load it again on request', async () => {
    let works = false;
    await openFiles({
      [list('site')]: () =>
        works ? listing(file('site/app.txt')) : serverError(500, 'permission denied'),
    });
    fireEvent.click(row('site'));
    const problem = await screen.findByText(/Could not load this folder/, undefined, {
      timeout: 3000,
    });
    expect(problem.textContent).toContain('permission denied');
    works = true;
    press('Retry');
    expect(await screen.findByTitle('app.txt')).toBeTruthy();
    expect(screen.queryByText(/Could not load this folder/)).toBeNull();
  });
});

describe('fresh information', () => {
  it('shows files created by an archive operation, also in open folders', async () => {
    let extracted = false;
    await openFiles({
      [list('site')]: () => listing(file(extracted ? 'site/extracted.txt' : 'site/app.txt')),
    });
    fireEvent.click(row('site'));
    await screen.findByTitle('app.txt');
    extracted = true;
    await act(async () => finishOperation(true, 0));
    expect(await screen.findByTitle('extracted.txt')).toBeTruthy();
  });

  it('shows the new size after a save, counted in bytes', async () => {
    let size = 3;
    await openFiles({
      [LIST]: () => listing(file('notes.txt', size)),
      [`POST ${FILES}/write`]: () => {
        size = 6;
        return {};
      },
    });
    await edit('notes.txt', 'café!');
    press('Save');
    await waitFor(() => expect(screen.getAllByText('6 B').length).toBeGreaterThanOrEqual(2));
    expect(unsaved()).toBe(false);
    expect(screen.queryByText('3 B')).toBeNull();
  });
});
