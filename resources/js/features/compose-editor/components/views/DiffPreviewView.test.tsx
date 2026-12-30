import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import { DiffPreviewView } from './DiffPreviewView';
import { ApiError } from '../../../../api/client';
import { patchApiV1ServersServeridStacksStacknameCompose } from '../../../../api/generated/compose/compose';
import type { ComposeChanges } from '../../types';

vi.mock('../../../../api/generated/compose/compose', () => ({
  patchApiV1ServersServeridStacksStacknameCompose: vi.fn(),
}));
vi.mock('react-diff-viewer-continued', () => ({
  default: ({ oldValue, newValue }: { oldValue: string; newValue: string }) => (
    <div>
      <pre data-testid="old">{oldValue}</pre>
      <pre data-testid="new">{newValue}</pre>
    </div>
  ),
}));

const updateCompose = vi.mocked(patchApiV1ServersServeridStacksStacknameCompose);
const answer = (original_yaml: string, modified_yaml: string) => ({
  success: true,
  data: { success: true, original_yaml, modified_yaml },
});
const imageChange = { service_changes: { web: { image: 'nginx:1.27' } } } as ComposeChanges;
const portChange = {
  service_changes: { web: { ports: [{ target: '80', published: '8080' }] } },
} as ComposeChanges;

function Providers({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

function view(changes: ComposeChanges, hasChanges = true) {
  return <DiffPreviewView serverId={1} stackName="app" changes={changes} hasChanges={hasChanges} />;
}

beforeEach(() => {
  window.matchMedia = vi
    .fn()
    .mockReturnValue({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() });
  updateCompose.mockImplementation(async (_server, _stack, request) =>
    answer('image: nginx:1.25\n', `changed: ${JSON.stringify(request.changes)}\n`)
  );
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('DiffPreviewView', () => {
  it('asks for nothing when there are no changes', async () => {
    render(view(imageChange, false), { wrapper: Providers });
    expect(screen.getByText('No changes to preview')).toBeTruthy();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(updateCompose).not.toHaveBeenCalled();
  });

  it('previews the pending changes without applying them', async () => {
    render(view(imageChange), { wrapper: Providers });
    expect(screen.getByText('Generating preview...')).toBeTruthy();
    await waitFor(() => expect(screen.getByTestId('new').textContent).toContain('nginx:1.27'));
    expect(screen.getByTestId('old').textContent).toBe('image: nginx:1.25\n');
    expect(updateCompose).toHaveBeenCalledWith(1, 'app', { changes: imageChange, preview: true });
    expect(screen.getByText('Changes detected')).toBeTruthy();
  });

  it('previews again when the pending changes change', async () => {
    const { rerender } = render(view(imageChange), { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId('new').textContent).toContain('nginx:1.27'));
    rerender(view(portChange));
    await waitFor(() => expect(screen.getByTestId('new').textContent).toContain('8080'));
    expect(updateCompose).toHaveBeenLastCalledWith(1, 'app', {
      changes: portChange,
      preview: true,
    });
  });

  it('says when the preview shows no differences', async () => {
    updateCompose.mockResolvedValue(answer('same\n', 'same\n'));
    render(view(imageChange), { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId('old').textContent).toBe('same\n'));
    expect(screen.getByText('No differences detected')).toBeTruthy();
  });

  it('shows a failed preview and recovers on retry', async () => {
    updateCompose.mockRejectedValueOnce(
      new ApiError(400, { error: { message: 'compose file is invalid' } })
    );
    render(view(imageChange), { wrapper: Providers });
    await waitFor(() => expect(screen.getByText('compose file is invalid')).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await waitFor(() => expect(screen.getByTestId('new').textContent).toContain('nginx:1.27'));
    expect(screen.queryByText('compose file is invalid')).toBeNull();
  });

  it('asks again when refreshed', async () => {
    render(view(imageChange), { wrapper: Providers });
    await waitFor(() => expect(screen.getByTestId('new')).toBeTruthy());
    updateCompose.mockResolvedValue(answer('image: nginx:1.26\n', 'image: nginx:1.27\n'));
    fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
    await waitFor(() => expect(screen.getByTestId('old').textContent).toBe('image: nginx:1.26\n'));
    expect(updateCompose).toHaveBeenCalledTimes(2);
  });

  it('shows the newest changes even when an older preview answers last', async () => {
    let answerOld: (value: unknown) => void = () => undefined;
    updateCompose.mockImplementationOnce(
      () => new Promise((resolve) => (answerOld = resolve as (value: unknown) => void)) as never
    );
    const { rerender } = render(view(imageChange), { wrapper: Providers });
    rerender(view(portChange));
    await waitFor(() => expect(screen.getByTestId('new').textContent).toContain('8080'));
    answerOld(answer('old\n', 'stale preview\n'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(screen.getByTestId('new').textContent).toContain('8080');
  });
});
