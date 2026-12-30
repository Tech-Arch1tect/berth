import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { RestoreBackupModal } from './RestoreBackupModal';
import type { Component, Run } from '../../../api/generated/models';

afterEach(cleanup);

function component(id: string, volume: string, snapshot?: string): Component {
  return {
    id,
    kind: 'volume',
    volume_name: volume,
    snapshot_id: snapshot,
    bytes_added: 0,
    bytes_processed: 0,
    duration_secs: 0,
    files_changed: 0,
    files_new: 0,
    files_unmodified: 0,
  };
}

function run(id: string, components: Component[]): Run {
  return {
    id,
    components,
    stack_name: 'app',
    started_at: '2026-11-01T10:00:00Z',
    status: 'completed',
  };
}

const first = run('run-1', [
  component('c-data', 'data', 'snap-1'),
  component('c-cache', 'cache', 'snap-2'),
  component('c-tmp', 'tmp'),
]);
const second = run('run-2', [component('c-logs', 'logs', 'snap-3')]);

function Harness({
  onConfirm,
}: {
  onConfirm: (ids: string[], keep: boolean, sparse: boolean) => void;
}) {
  const [isOpen, setIsOpen] = useState(false);
  const [selectedRun, setSelectedRun] = useState(first);
  return (
    <>
      <button onClick={() => setIsOpen(true)}>Open</button>
      <button onClick={() => setSelectedRun(second)}>Show second run</button>
      <button onClick={() => setSelectedRun({ ...selectedRun })}>Refetch run</button>
      {isOpen && (
        <RestoreBackupModal
          run={selectedRun}
          stackname="app"
          pending={false}
          error={null}
          canStopStack
          canWriteFiles
          canManageSecrets
          onClose={() => setIsOpen(false)}
          onConfirm={onConfirm}
        />
      )}
    </>
  );
}

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const checkbox = (name: RegExp) => screen.getByRole('checkbox', { name }) as HTMLInputElement;

describe('RestoreBackupModal', () => {
  it('opens with every restorable component selected and the default options', () => {
    render(<Harness onConfirm={vi.fn()} />);
    click('Open');
    expect(checkbox(/^Volume\s*data$/).checked).toBe(true);
    expect(checkbox(/^Volume\s*cache$/).checked).toBe(true);
    expect(screen.queryByRole('checkbox', { name: /tmp/ })).toBeNull();
    expect(screen.getByText(/cannot be\s+restored/)).toBeTruthy();
    expect(checkbox(/Keep files created after this backup/).checked).toBe(false);
    expect(checkbox(/Sparse restore/).checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Restore 2 components' })).toBeTruthy();
  });

  it('confirms with the chosen components and options', () => {
    const onConfirm = vi.fn();
    render(<Harness onConfirm={onConfirm} />);
    click('Open');
    fireEvent.click(checkbox(/^Volume\s*cache$/));
    fireEvent.click(checkbox(/Keep files created after this backup/));
    fireEvent.click(checkbox(/Sparse restore/));
    click('Restore 1 component');
    expect(onConfirm).toHaveBeenCalledWith(['c-data'], true, false);
  });

  it('returns to the defaults when reopened after changes were cancelled', () => {
    render(<Harness onConfirm={vi.fn()} />);
    click('Open');
    fireEvent.click(checkbox(/^Volume\s*data$/));
    fireEvent.click(checkbox(/Keep files created after this backup/));
    fireEvent.click(checkbox(/Sparse restore/));
    click('Cancel');
    click('Open');
    expect(checkbox(/^Volume\s*data$/).checked).toBe(true);
    expect(checkbox(/Keep files created after this backup/).checked).toBe(false);
    expect(checkbox(/Sparse restore/).checked).toBe(true);
  });

  it('selects the new run components when the run changes while open', () => {
    render(<Harness onConfirm={vi.fn()} />);
    click('Open');
    click('Show second run');
    expect(checkbox(/^Volume\s*logs$/).checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Restore 1 component' })).toBeTruthy();
  });

  it('keeps the user choices when the same run is refetched while open', () => {
    render(<Harness onConfirm={vi.fn()} />);
    click('Open');
    fireEvent.click(checkbox(/^Volume\s*cache$/));
    fireEvent.click(checkbox(/Sparse restore/));
    click('Refetch run');
    expect(checkbox(/^Volume\s*cache$/).checked).toBe(false);
    expect(checkbox(/Sparse restore/).checked).toBe(false);
  });

  it('leaves out the stack directory and secrets for users who may not write them', () => {
    const onConfirm = vi.fn();
    const mixed = run('run-3', [
      { ...component('c-dir', '', 'snap-4'), kind: 'stack-directory', source_path: '/stacks/app' },
      { ...component('c-secrets', '', 'snap-5'), kind: 'secrets', source_path: '/secrets/app' },
      component('c-data', 'data', 'snap-6'),
    ]);
    render(
      <RestoreBackupModal
        run={mixed}
        stackname="app"
        pending={false}
        error={null}
        canStopStack
        canWriteFiles={false}
        canManageSecrets={false}
        onClose={vi.fn()}
        onConfirm={onConfirm}
      />
    );
    expect(checkbox(/^Stack directory/).checked).toBe(false);
    expect(checkbox(/^Stack directory/).disabled).toBe(true);
    expect(checkbox(/^Secrets/).disabled).toBe(true);
    expect(screen.getByText('Restoring secrets needs the secrets.manage permission.')).toBeTruthy();
    fireEvent.click(checkbox(/^Secrets/));
    click('Restore 1 component');
    expect(onConfirm).toHaveBeenCalledWith(['c-data'], false, true);
  });
});
