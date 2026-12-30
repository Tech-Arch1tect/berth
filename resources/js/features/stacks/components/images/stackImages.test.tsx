import { cleanup, fireEvent, screen } from '@testing-library/react';
import { Toaster } from 'react-hot-toast';
import { afterEach, expect, it, vi } from 'vitest';
import { ServerStackProvider } from '../../../../shared/contexts/ServerStackContext';
import { renderWithApi } from '../../../../shared/testing/renderWithApi';
import { StackImagesTab } from './StackImagesTab';

const image = {
  container_name: 'app-web-1',
  image_name: 'nginx:1.29',
  image_id: `sha256:${'ab'.repeat(32)}`,
  image_info: {
    architecture: 'amd64',
    os: 'linux',
    size: 2048,
    created: '2026-11-01T00:00:00Z',
    author: '',
    docker_version: '',
    repo_tags: ['nginx:1.29'],
    repo_digests: ['nginx@sha256:feed'],
    rootfs: { layers: ['a', 'b'] },
    config: {
      user: 'nginx',
      working_dir: '/srv',
      exposed_ports: { '80/tcp': {} },
      cmd: ['nginx', '-g', 'daemon off;'],
      env: ['MODE=live'],
      labels: { maintainer: 'team' },
    },
  },
  image_history: [
    { id: '1', created: 1760000000, size: 1024, created_by: '/bin/sh -c apt-get update' },
    { id: '2', created: 1760000000, size: 0, created_by: '/bin/sh -c #(nop)  CMD ["nginx"]' },
    { id: '3', created: 1760000000, size: 0, created_by: 'LABEL note=see CMD below' },
  ],
};

const open = async () => {
  renderWithApi(
    <ServerStackProvider serverId={1} stackName="app" serverName="local">
      <StackImagesTab
        services={[]}
        checks={{ error: null, refetch: () => undefined }}
        onSelectService={() => undefined}
      />
      <Toaster />
    </ServerStackProvider>,
    {
      'GET /api/v1/servers/1/stacks/app/images': {
        body: { success: true, data: { images: [image] } },
      },
    }
  );
  await screen.findByText('app-web-1');
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it('says when the browser refuses to copy', async () => {
  vi.stubGlobal('navigator', {
    clipboard: { writeText: () => Promise.reject(new Error('denied')) },
  });
  await open();
  click('Copy image name');
  expect(await screen.findByText(/refused to copy/)).toBeTruthy();
});

it('shows every detail and the build steps', async () => {
  await open();
  click('Show details of nginx:1.29');
  for (const text of ['abababababab', 'nginx@sha256:feed', '80/tcp', '/srv', 'MODE=live']) {
    expect(screen.getByText(text)).toBeTruthy();
  }
  expect(screen.getByText('nginx -g daemon off;')).toBeTruthy();
  expect(screen.getByText(/maintainer/)).toBeTruthy();
  click(/Dockerfile History \(3 layers\)/);
  expect(screen.getByText('apt-get update')).toBeTruthy();
  expect(screen.getByText('["nginx"]')).toBeTruthy();
  expect(screen.getByText('note=see CMD below')).toBeTruthy();
  click('Hide details of nginx:1.29');
  expect(screen.queryByText('abababababab')).toBeNull();
});
