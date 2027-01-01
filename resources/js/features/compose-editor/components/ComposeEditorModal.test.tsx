import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import {
  renderWithApi,
  serverError,
  type ApiReply,
  type ApiRoutes,
} from '../../../shared/testing/renderWithApi';
import type { ComposeChanges } from '../types';
import { ComposeEditorModal } from './ComposeEditorModal';

vi.mock('react-diff-viewer-continued', () => ({ default: () => null }));
vi.mock('@tanstack/react-router', () => ({ useBlocker: () => ({ status: 'idle' }) }));

window.ResizeObserver = class {
  observe() {}
  unobserve() {}
  disconnect() {}
} as unknown as typeof ResizeObserver;
Object.defineProperty(HTMLElement.prototype, 'clientWidth', { configurable: true, value: 1000 });

afterEach(cleanup);

const url = '/api/v1/servers/1/stacks/demo/compose';

const onClose = vi.fn();
const composeReply = (compose: Record<string, unknown>): ApiReply => ({
  body: { success: true, data: { compose_file: 'compose.yml', ...compose } },
});

function renderEditor(routes: ApiRoutes) {
  onClose.mockClear();
  return renderWithApi(
    <ComposeEditorModal
      isOpen
      onClose={onClose}
      serverId={1}
      stackName="demo"
      composeFile="compose.yml"
      canManageSecrets={false}
    />,
    { [`PATCH ${url}`]: { body: { success: true, data: { success: true } } }, ...routes }
  );
}

async function openEditor(compose: Record<string, unknown>) {
  const { sent } = renderEditor({ [`GET ${url}`]: composeReply(compose) });
  await screen.findByRole('button', { name: 'Add service' });
  return async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Preview Changes' }));
    await waitFor(() => expect(sent('PATCH')).toHaveLength(1));
    return (sent('PATCH')[0].body as { changes: ComposeChanges }).changes;
  };
}

const type = (element: HTMLElement, value: string) =>
  fireEvent.change(element, { target: { value } });
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const openTab = (name: string) => fireEvent.click(screen.getByRole('tab', { name }));
const valueInput = (value: string) => screen.getByDisplayValue(value) as HTMLInputElement;
const removeRow = (name: string) => press(`Remove ${name}`);
const group = (name: string) => within(screen.getByRole('group', { name }));

describe('secret values', () => {
  it('stay hidden when another service is opened', async () => {
    await openEditor({
      services: {
        api: { image: 'a', environment: { API_TOKEN: 'token-value', MODE: 'dev' } },
        db: { image: 'b', environment: { POSTGRES_PASSWORD: 'db-value' } },
      },
    });
    expect(valueInput('token-value').type).toBe('password');
    expect(valueInput('dev').type).toBe('text');

    press('db');
    expect(valueInput('db-value').type).toBe('password');
  });

  it('are hidden again after another service with the same variable was revealed', async () => {
    await openEditor({
      services: {
        api: { image: 'a', environment: { PASSWORD: 'one' } },
        db: { image: 'b', environment: { PASSWORD: 'two' } },
      },
    });
    fireEvent.click(screen.getByTitle('Show value'));
    expect(valueInput('one').type).toBe('text');
    press('db');
    expect(valueInput('two').type).toBe('password');
  });

  it('stay hidden while their variable is renamed', async () => {
    await openEditor({ services: { api: { image: 'a', environment: { PASSWORD: 'one' } } } });
    type(valueInput('PASSWORD'), 'PASSWOR');
    expect(valueInput('one').type).toBe('password');
  });
});

describe('opening, saving and closing', () => {
  it('offers to try again when the file could not be loaded', async () => {
    let failed = false;
    renderEditor({
      [`GET ${url}`]: () => {
        if (failed) return composeReply({ services: { api: { image: 'a' } } });
        failed = true;
        return serverError(500, 'agent is offline');
      },
    });
    expect(await screen.findByText('agent is offline')).toBeTruthy();
    press('Try again');
    expect(await screen.findByRole('button', { name: 'Add service' })).toBeTruthy();
  });

  it('stays on the renamed service and shows the saved file', async () => {
    let saved = false;
    renderEditor({
      [`GET ${url}`]: () =>
        composeReply({
          services: saved
            ? { api: { image: 'a' }, store: { image: 'b:2' } }
            : { api: { image: 'a' }, db: { image: 'b:1' } },
        }),
      [`PATCH ${url}`]: () => {
        saved = true;
        return { body: { success: true, data: { success: true } } };
      },
    });
    await screen.findByRole('button', { name: 'Add service' });
    press('db');
    press('Rename service db');
    type(screen.getByLabelText('New Service Name'), 'store');
    press('Rename Service');
    type(valueInput('b:1'), 'b:2');
    press('Preview Changes');
    press('Save All Changes');
    await waitFor(() => expect(screen.queryByText('Unsaved changes')).toBeNull());
    openTab('Services');
    expect(screen.getByRole('heading', { name: 'store' })).toBeTruthy();
    expect(valueInput('b:2')).toBeTruthy();
    expect(screen.queryByText('(renamed)')).toBeNull();
  });

  it('keeps the edits and says why when saving is refused', async () => {
    renderEditor({
      [`GET ${url}`]: composeReply({ services: { api: { image: 'a' } } }),
      [`PATCH ${url}`]: serverError(422, 'invalid compose change'),
    });
    await screen.findByRole('button', { name: 'Add service' });
    type(valueInput('a'), 'b');
    press('Preview Changes');
    press('Save All Changes');
    expect((await screen.findByRole('alert')).textContent).toBe('invalid compose change');
    openTab('Services');
    expect(valueInput('b')).toBeTruthy();
  });

  it('asks for a new preview after another edit', async () => {
    await openEditor({ services: { api: { image: 'a' } } });
    type(valueInput('a'), 'b');
    press('Preview Changes');
    expect(screen.getByRole('button', { name: 'Save All Changes' })).toBeTruthy();
    openTab('Services');
    type(valueInput('b'), 'c');
    expect(screen.queryByRole('button', { name: 'Save All Changes' })).toBeNull();
    press('Preview Changes');
    expect(screen.getByRole('button', { name: 'Save All Changes' })).toBeTruthy();
  });

  it('asks before closing with unsaved changes only', async () => {
    await openEditor({ services: { api: { image: 'a' } } });
    press('Close modal');
    expect(onClose).toHaveBeenCalledTimes(1);

    type(valueInput('a'), 'b');
    press('Close modal');
    expect(onClose).toHaveBeenCalledTimes(1);
    press('Keep editing');
    expect(valueInput('b')).toBeTruthy();
    press('Close modal');
    press('Discard changes');
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});

describe('adding, renaming and removing services', () => {
  const services = {
    api: { image: 'a', depends_on: ['db'] },
    db: { image: 'b' },
  };

  it('adds a service from one form', async () => {
    const changes = await openEditor({ services });
    press('Add service');
    const dialog = within(screen.getByRole('dialog', { name: 'Add Service' }));
    const submit = () => fireEvent.click(dialog.getByRole('button', { name: 'Add Service' }));
    submit();
    expect(dialog.getByText('Enter a name')).toBeTruthy();
    type(dialog.getByLabelText('Name'), 'db');
    submit();
    expect(dialog.getByText('A service with this name already exists')).toBeTruthy();
    type(dialog.getByLabelText('Name'), 'cache');
    submit();
    expect(dialog.getByRole('alert').textContent).toBe('Enter an image');

    type(dialog.getByLabelText('Image'), 'redis:7');
    fireEvent.click(dialog.getByRole('button', { name: 'Add Port' }));
    type(dialog.getByLabelText('Published'), '6379');
    type(dialog.getByLabelText('Target'), '6379');
    const variables = within(dialog.getByRole('group', { name: 'Environment Variables' }));
    fireEvent.click(variables.getByRole('button', { name: 'Add' }));
    type(variables.getByPlaceholderText('KEY'), 'REDIS_PASSWORD');
    type(variables.getByPlaceholderText('value'), 'x');
    expect((variables.getByPlaceholderText('value') as HTMLInputElement).type).toBe('password');
    submit();

    expect(screen.getByRole('heading', { name: 'cache' })).toBeTruthy();
    const { add_services } = await changes();
    expect(add_services).toMatchObject({
      cache: {
        image: 'redis:7',
        ports: [{ target: '6379', published: '6379' }],
        environment: { REDIS_PASSWORD: 'x' },
      },
    });
  });

  it('starts a rename from the current name each time', async () => {
    await openEditor({ services });
    press('Rename service db');
    type(screen.getByLabelText('New Service Name'), 'api');
    press('Rename Service');
    expect(screen.getByText('A service with this name already exists')).toBeTruthy();
    press('Cancel');
    press('Rename service db');
    expect((screen.getByLabelText('New Service Name') as HTMLInputElement).value).toBe('db');
    expect(screen.queryByText('A service with this name already exists')).toBeNull();
    expect(screen.getByText(/in api will be updated/)).toBeTruthy();
    press('Rename Service');
    expect(screen.queryByText('(renamed)')).toBeNull();
  });

  it('says a removal waits for the save and what blocks it', async () => {
    const changes = await openEditor({ services });
    press('Remove service db');
    expect(screen.getByText(/api still depends on it/)).toBeTruthy();
    expect(screen.queryByText(/cannot be undone/)).toBeNull();
    press('Remove');
    expect(screen.queryByRole('button', { name: 'db' })).toBeNull();
    expect((await changes()).delete_services).toEqual(['db']);
  });
});

describe('variables', () => {
  it('disappear when removed and send only what changed', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', environment: ['KEEP=1', 'GONE=2', 'EDIT=3'] } },
    });
    removeRow('GONE');
    expect(screen.queryByDisplayValue('GONE')).toBeNull();
    type(valueInput('3'), '4');
    expect((await changes()).service_changes).toEqual({
      api: { environment: { GONE: null, EDIT: '4' } },
    });
  });

  it('can be removed from a renamed service', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', environment: { GONE: '2' } } },
    });
    press('Rename service api');
    type(screen.getByLabelText('New Service Name'), 'site');
    press('Rename Service');
    await screen.findByText('(renamed)');
    removeRow('GONE');
    expect((await changes()).service_changes).toEqual({ api: { environment: { GONE: null } } });
  });
});

describe('name and value lists', () => {
  it('keep the cursor in the name while it is typed', async () => {
    await openEditor({ services: { api: { image: 'a', labels: { tier: 'web' } } } });
    const name = valueInput('tier');
    name.focus();
    type(name, 'tiers');
    expect(document.activeElement).toBe(name);
    expect(name.value).toBe('tiers');
  });

  it('do not drop a value while its name passes through one already used', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', labels: { A: '1', B: '2' } } },
    });
    const name = valueInput('B');
    type(name, 'A');
    expect(screen.getByText(/already used/)).toBeTruthy();
    expect(valueInput('1')).toBeTruthy();
    type(name, 'AB');
    expect(screen.queryByText(/already used/)).toBeNull();
    expect((await changes()).service_changes).toEqual({
      api: { labels: { B: null, AB: '2' } },
    });
  });

  it('send a new row only once it has a name', async () => {
    const changes = await openEditor({ services: { api: { image: 'a' } } });
    fireEvent.click(group('Labels').getByRole('button', { name: 'Add' }));
    expect(screen.queryByText('Unsaved changes')).toBeNull();
    type(group('Labels').getByPlaceholderText('key'), 'tier');
    type(group('Labels').getByPlaceholderText('value'), 'web');
    expect((await changes()).service_changes).toEqual({ api: { labels: { tier: 'web' } } });
  });

  it('show the saved values again after discarding', async () => {
    await openEditor({ services: { api: { image: 'a', labels: { tier: 'web' } } } });
    type(valueInput('web'), 'db');
    press('Discard All');
    expect(valueInput('web')).toBeTruthy();
  });
});

describe('lists', () => {
  it('leave out blank entries', async () => {
    const changes = await openEditor({
      services: { api: { build: { context: '.', platforms: ['linux/arm64'] } } },
    });
    const platforms = group('Platforms');
    fireEvent.click(platforms.getByRole('button', { name: 'Add' }));
    fireEvent.click(platforms.getByRole('button', { name: 'Add' }));
    const inputs = platforms.getAllByPlaceholderText('linux/amd64');
    expect(inputs).toHaveLength(3);
    type(inputs[2], 'linux/amd64');
    expect((await changes()).service_changes?.api.build?.platforms).toEqual([
      'linux/arm64',
      'linux/amd64',
    ]);
  });

  it('reorder and extend a command written as text', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', command: 'npm run "my task"' } },
    });
    const command = group('Command');
    fireEvent.click(command.getByRole('button', { name: 'Move my task up' }));
    expect((await changes()).service_changes).toEqual({
      api: { command: { values: ['npm', 'my task', 'run'] } },
    });
  });
});

describe('durations and sizes', () => {
  const withPolicy = (policy: Record<string, unknown>, limits = {}) => ({
    services: { api: { image: 'a', deploy: { restart_policy: policy, resources: { limits } } } },
  });

  it('show a duration they cannot split as it is written', async () => {
    await openEditor(withPolicy({ delay: '1m30s' }));
    press('Restart Policy');
    expect(valueInput('1m30s')).toBeTruthy();
  });

  it('show the unit in the file and keep it when the number changes', async () => {
    const changes = await openEditor(withPolicy({ delay: '1h', condition: 'any' }));
    press('Restart Policy');
    type(screen.getByLabelText('Delay'), '1.5');
    expect((await changes()).service_changes?.api.deploy?.restart_policy).toEqual({
      delay: '1.5h',
      condition: 'any',
    });
  });

  it('change the unit of a size without changing its number', async () => {
    const changes = await openEditor(withPolicy({}, { memory: '512MB' }));
    press('Resources');
    const units = screen.getAllByLabelText('Memory unit') as HTMLSelectElement[];
    expect(units[0].value).toBe('m');
    type(units[0], 'g');
    expect((await changes()).service_changes?.api.deploy?.resources?.limits).toEqual({
      memory: '512g',
    });
  });
});

describe('compose files written in short forms', () => {
  it('opens a volume without options and sends only the added one', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a' } },
      volumes: { data: null, tuned: { driver_opts: { size: 5 } } },
    });
    openTab('Volumes');
    expect(screen.getByText('data')).toBeTruthy();
    type(screen.getByPlaceholderText('New volume name'), 'cache');
    press('Add Volume');
    expect((await changes()).volume_changes).toEqual({ cache: {} });
  });

  it('sends numeric options as text', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a' } },
      volumes: { tuned: { driver_opts: { size: 5 }, labels: ['a=b'] } },
    });
    openTab('Volumes');
    fireEvent.click(screen.getByText('tuned'));
    type(valueInput('5'), '6');
    expect((await changes()).volume_changes).toEqual({
      tuned: { driver_opts: { size: '6' }, labels: { a: 'b' } },
    });
  });

  it('shows networks written as a list as connected and can add one', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', networks: ['back'] } },
      networks: { back: null, front: null },
    });
    expect(screen.getByText('back', { selector: 'span' })).toBeTruthy();
    type(screen.getByDisplayValue('+ Connect network'), 'front');
    expect((await changes()).service_changes).toEqual({
      api: { networks: { back: null, front: {} } },
    });
  });

  it('keeps the path of a build written as text, and its platforms', async () => {
    const changes = await openEditor({
      services: {
        api: { build: './app' },
        web: {
          build: { context: './web', platforms: ['linux/arm64'], args: ['A=1'], cache_to: ['x'] },
        },
      },
    });
    type(screen.getByPlaceholderText('production'), 'prod');
    press('web');
    type(screen.getByPlaceholderText('production'), 'prod');
    expect((await changes()).service_changes).toEqual({
      api: { build: { context: './app', target: 'prod' } },
      web: {
        build: {
          context: './web',
          platforms: ['linux/arm64'],
          args: { A: '1' },
          cache_to: ['x'],
          target: 'prod',
        },
      },
    });
  });

  it('sends numeric resource limits as text', async () => {
    const changes = await openEditor({
      services: {
        api: { image: 'a', deploy: { replicas: 7, resources: { limits: { cpus: 0.5 } } } },
      },
    });
    type(valueInput('7'), '8');
    expect((await changes()).service_changes).toEqual({
      api: { deploy: { replicas: 8, resources: { limits: { cpus: '0.5' } } } },
    });
  });
});

describe('networks, volumes, secrets and configs', () => {
  it('reads a secret from an environment variable', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a' } },
      secrets: { token: { file: './token.txt' } },
    });
    openTab('Secrets');
    fireEvent.click(screen.getByText('token'));
    type(screen.getByLabelText('Source Type'), 'environment');
    type(screen.getByLabelText('Environment Variable Name'), 'TOKEN');
    expect((await changes()).secret_changes).toEqual({ token: { environment: 'TOKEN' } });
  });

  it('keeps the chosen source while its value is empty', async () => {
    await openEditor({
      services: { api: { image: 'a' } },
      secrets: { token: { environment: 'TOKEN' } },
    });
    openTab('Secrets');
    fireEvent.click(screen.getByText('token'));
    type(screen.getByLabelText('Environment Variable Name'), '');
    expect(screen.getByLabelText('Environment Variable Name')).toBeTruthy();
  });

  it('does not offer to change a config written inline', async () => {
    await openEditor({
      services: { api: { image: 'a' } },
      configs: { site: { content: 'hello' } },
    });
    openTab('Configs');
    fireEvent.click(screen.getByText('site'));
    expect(screen.getByText(/written in the compose file/)).toBeTruthy();
    expect(screen.queryByLabelText('Source Type')).toBeNull();
  });

  it('drops settings an external network cannot have', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a' } },
      networks: { back: { driver: 'overlay', labels: { a: 'b' }, name: 'real' } },
    });
    openTab('Networks');
    fireEvent.click(screen.getByText('back'));
    fireEvent.click(screen.getByLabelText('External network'));
    expect(valueInput('real')).toBeTruthy();
    expect((await changes()).network_changes).toEqual({ back: { external: true, name: 'real' } });
  });

  it('shows a driver outside the usual list', async () => {
    await openEditor({
      services: { api: { image: 'a' } },
      volumes: { media: { driver: 'rclone' } },
    });
    openTab('Volumes');
    fireEvent.click(screen.getByText('media'));
    expect((screen.getByLabelText('Driver') as HTMLSelectElement).value).toBe('rclone');
  });

  it('edits one subnet and keeps the others', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a' } },
      networks: {
        back: { ipam: { config: [{ subnet: '10.1.0.0/16' }, { subnet: '10.2.0.0/16' }] } },
        front: null,
      },
    });
    openTab('Networks');
    fireEvent.click(screen.getByText('back'));
    type(screen.getAllByLabelText('Gateway')[1], '10.2.0.1');
    expect((await changes()).network_changes).toEqual({
      back: {
        ipam: {
          config: [{ subnet: '10.1.0.0/16' }, { subnet: '10.2.0.0/16', gateway: '10.2.0.1' }],
        },
      },
    });
  });

  it('explains why a name cannot be added', async () => {
    await openEditor({ services: { api: { image: 'a' } }, networks: { back: null } });
    openTab('Networks');
    type(screen.getByPlaceholderText('New network name'), 'back');
    press('Add Network');
    expect(screen.getByText('back already exists')).toBeTruthy();
    type(screen.getByPlaceholderText('New network name'), 'my net');
    press('Add Network');
    expect(screen.getByText(/letters, numbers/)).toBeTruthy();
    expect(screen.queryByText('Unsaved changes')).toBeNull();
  });

  it('removes only the chosen entry', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a' } },
      configs: { one: { file: './1' }, two: { file: './2' } },
    });
    openTab('Configs');
    press('Remove two');
    expect(screen.queryByText('two')).toBeNull();
    expect((await changes()).config_changes).toEqual({ two: null });
  });
});

describe('health checks', () => {
  it('opens a test written as text', async () => {
    await openEditor({
      services: { api: { image: 'a', healthcheck: { test: 'curl localhost' } } },
    });
    expect(valueInput('curl localhost')).toBeTruthy();
  });

  it('keeps the quoting of a command list when it is edited', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', healthcheck: { test: ['CMD', 'sh', '-c', 'a && b'] } } },
    });
    type(valueInput("sh -c 'a && b'"), "sh -c 'a && c'");
    expect((await changes()).service_changes).toEqual({
      api: { healthcheck: { test: ['CMD-SHELL', "sh -c 'a && c'"] } },
    });
  });

  it('never replaces a cleared test with one that always passes', async () => {
    const changes = await openEditor({
      services: {
        api: { image: 'a', healthcheck: { test: ['CMD-SHELL', 'check'], interval: '5s' } },
      },
    });
    type(valueInput('check'), '');
    expect((await changes()).service_changes).toEqual({ api: { healthcheck: { interval: '5s' } } });
  });

  it('keeps the test when the check is turned off and on again', async () => {
    const changes = await openEditor({
      services: {
        api: { image: 'a', healthcheck: { test: ['CMD-SHELL', 'check'], disable: true } },
      },
    });
    type(screen.getByDisplayValue('Disabled'), 'enabled');
    expect((await changes()).service_changes?.api.healthcheck).toMatchObject({
      test: ['CMD-SHELL', 'check'],
    });
  });
});

describe('health check timing', () => {
  const openCheck = (healthcheck: Record<string, unknown>) =>
    openEditor({ services: { api: { image: 'a', healthcheck } } });

  it('changes a number and keeps the unit in the file', async () => {
    const changes = await openCheck({ test: 'check', interval: '2m', timeout: '500ms' });
    type(screen.getByLabelText('Interval'), '3');
    expect((screen.getByLabelText('Timeout unit') as HTMLSelectElement).value).toBe('ms');
    expect((await changes()).service_changes?.api.healthcheck).toEqual({
      test: ['CMD-SHELL', 'check'],
      interval: '3m',
      timeout: '500ms',
    });
  });

  it('sets the interval used while the container starts', async () => {
    const changes = await openCheck({ test: 'check', start_period: '1m30s' });
    expect(valueInput('1m30s')).toBeTruthy();
    type(screen.getByLabelText('Start Interval'), '2');
    expect((await changes()).service_changes?.api.healthcheck).toEqual({
      test: ['CMD-SHELL', 'check'],
      start_period: '1m30s',
      start_interval: '2s',
    });
  });
});

describe('settings the editor does not offer', () => {
  it('are named, and never sent', async () => {
    const changes = await openEditor({
      services: {
        api: { image: 'a', container_name: 'x', env_file: '.env', user: '1000', secrets: ['s'] },
        db: { image: 'b' },
      },
    });
    expect(screen.getByText(/Also set in the file/).textContent).toContain(
      'container_name, env_file, secrets, user'
    );
    type(valueInput('a'), 'a:2');
    press('db');
    expect(screen.queryByText(/Also set in the file/)).toBeNull();
    expect((await changes()).service_changes).toEqual({ api: { image: 'a:2' } });
  });
});

describe('while a save is running', () => {
  it('nothing can be changed, but other services can be looked at', async () => {
    renderEditor({
      [`GET ${url}`]: composeReply({
        services: { api: { image: 'a' }, db: { image: 'b' } },
        networks: { back: null },
      }),
      [`PATCH ${url}`]: () => new Promise<never>(() => {}) as unknown as ApiReply,
    });
    await screen.findByRole('button', { name: 'Add service' });
    type(valueInput('a'), 'a:2');
    press('Preview Changes');
    press('Save All Changes');
    openTab('Services');
    press('db');
    await waitFor(() => expect(valueInput('b').matches(':disabled')).toBe(true));
    const isBlocked = (name: string) => screen.getByRole('button', { name }).matches(':disabled');
    expect(['Add service', 'Rename service db', 'Remove service db'].map(isBlocked)).toEqual([
      true,
      true,
      true,
    ]);
    openTab('Networks');
    expect(isBlocked('Remove back')).toBe(true);
    expect(screen.getByPlaceholderText('New network name').matches(':disabled')).toBe(true);
  });
});

describe('service networks', () => {
  it('accepts an IPv6 address and keeps the priority', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', networks: { back: { priority: 5 } } } },
      networks: { back: null },
    });
    fireEvent.click(screen.getByText('back', { selector: 'span' }));
    const address = screen.getByPlaceholderText('e.g., 2001:db8::10') as HTMLInputElement;
    type(address, '2001:db8::1');
    expect(valueInput('2001:db8::1')).toBeTruthy();
    expect((await changes()).service_changes).toEqual({
      api: { networks: { back: { priority: 5, ipv6_address: '2001:db8::1' } } },
    });
  });
});

describe('clearing a section', () => {
  it('sends the cleared deploy settings', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a', deploy: { replicas: 7 } } },
    });
    press('Clear All');
    expect(screen.queryByDisplayValue('7')).toBeNull();
    expect((await changes()).service_changes).toEqual({ api: { deploy: {} } });
  });
});
