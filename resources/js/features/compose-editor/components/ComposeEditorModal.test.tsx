import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderWithApi } from '../../../shared/testing/renderWithApi';
import type { ComposeChanges } from '../types';
import { ComposeEditorModal } from './ComposeEditorModal';

vi.mock('react-diff-viewer-continued', () => ({ default: () => null }));

afterEach(cleanup);

const url = '/api/v1/servers/1/stacks/demo/compose';

async function openEditor(compose: Record<string, unknown>) {
  const { sent } = renderWithApi(
    <ComposeEditorModal
      isOpen
      onClose={() => {}}
      serverId={1}
      stackName="demo"
      composeFile="compose.yml"
      canManageSecrets={false}
    />,
    {
      [`GET ${url}`]: {
        body: { success: true, data: { compose_file: 'compose.yml', ...compose } },
      },
      [`PATCH ${url}`]: { body: { success: true, data: { success: true } } },
    }
  );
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
    type(screen.getByPlaceholderText('my-service'), 'site');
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
    press('Volumes');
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
    press('Volumes');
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
    press('Secrets');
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
    press('Secrets');
    fireEvent.click(screen.getByText('token'));
    type(screen.getByLabelText('Environment Variable Name'), '');
    expect(screen.getByLabelText('Environment Variable Name')).toBeTruthy();
  });

  it('does not offer to change a config written inline', async () => {
    await openEditor({
      services: { api: { image: 'a' } },
      configs: { site: { content: 'hello' } },
    });
    press('Configs');
    fireEvent.click(screen.getByText('site'));
    expect(screen.getByText(/written in the compose file/)).toBeTruthy();
    expect(screen.queryByLabelText('Source Type')).toBeNull();
  });

  it('drops settings an external network cannot have', async () => {
    const changes = await openEditor({
      services: { api: { image: 'a' } },
      networks: { back: { driver: 'overlay', labels: { a: 'b' }, name: 'real' } },
    });
    press('Networks');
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
    press('Volumes');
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
    press('Networks');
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
    press('Networks');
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
    press('Configs');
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
