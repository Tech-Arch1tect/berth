import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { StackToolbar } from './StackToolbar';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}));
vi.mock('../services/StackQuickActions', () => ({ StackQuickActions: () => null }));

afterEach(cleanup);

const renderToolbar = (canManage: boolean, canEditCompose: boolean) =>
  render(
    <StackToolbar
      stackName="app"
      serverName="local"
      serverId={1}
      services={[]}
      connectionStatus="connected"
      canManage={canManage}
      canEditCompose={canEditCompose}
      isOperationRunning={false}
      isRefreshing={false}
      onQuickOperation={vi.fn()}
      onRefresh={vi.fn()}
      onCopyDocs={vi.fn()}
      onDownloadDocs={vi.fn()}
      onAdvancedOperations={vi.fn()}
      onOpenComposeEditor={vi.fn()}
    />
  );

describe('StackToolbar', () => {
  it('offers the compose editor to users who may read and write the files, not to stack managers', () => {
    renderToolbar(true, false);
    expect(screen.queryByTitle('Compose Editor')).toBeNull();
    expect(screen.getByTitle('Advanced operations')).toBeTruthy();
    cleanup();

    renderToolbar(false, true);
    expect(screen.getByTitle('Compose Editor')).toBeTruthy();
    expect(screen.queryByTitle('Advanced operations')).toBeNull();
  });
});
