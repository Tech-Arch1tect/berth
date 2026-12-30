import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { BackupOptionsModal } from './BackupOptionsModal';
import { buildRestoreOptions } from '../utils';

beforeEach(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(cleanup);

const renderModal = (canStopStack: boolean, onConfirm = vi.fn()) =>
  render(
    <BackupOptionsModal
      stackname="app"
      pending={false}
      error={null}
      canStopStack={canStopStack}
      onClose={vi.fn()}
      onConfirm={onConfirm}
    />
  );

const radio = (name: RegExp) => screen.getByRole('radio', { name }) as HTMLInputElement;

describe('stopping the stack for a backup or restore', () => {
  it('offers stop and pause only to users who may manage the stack', () => {
    const onConfirm = vi.fn();
    renderModal(false, onConfirm);
    expect(radio(/Stop the stack first/).disabled).toBe(true);
    expect(radio(/Pause the stack first/).disabled).toBe(true);
    expect(screen.getAllByText('Needs the stacks.manage permission on this stack.')).toHaveLength(
      2
    );
    fireEvent.click(radio(/Stop the stack first/));
    fireEvent.click(screen.getByRole('button', { name: 'Back up' }));
    expect(onConfirm).toHaveBeenCalledWith('', '');
  });

  it('lets a user who may manage the stack stop it', () => {
    const onConfirm = vi.fn();
    renderModal(true, onConfirm);
    fireEvent.click(radio(/Stop the stack first/));
    fireEvent.click(screen.getByRole('button', { name: 'Back up' }));
    expect(onConfirm).toHaveBeenCalledWith('stop', '');
  });

  it('asks the agent to stop the stack for a restore only when the user may', () => {
    expect(buildRestoreOptions('r1', ['c1'], false, true, false)).not.toContain('--stop');
    expect(buildRestoreOptions('r1', ['c1'], false, true, true)).toContain('--stop');
  });
});
