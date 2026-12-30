import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderWithApi, serverError } from '../../../shared/testing/renderWithApi';
import { showToast } from '../../../shared/utils/toast';
import { useFileManager } from './useFileManager';

vi.mock('../../operations/hooks/useOperations', () => ({
  useOperations: () => ({ startOperation: vi.fn() }),
}));

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function CreateFile() {
  const manager = useFileManager({ serverid: 1, stackname: 'web', canRead: true, canWrite: true });
  return (
    <>
      <button onClick={() => manager.handleFileOperation('create')}>Open</button>
      <button
        onClick={() =>
          manager
            .handleOperationConfirm({ path: 'notes.txt', content: '', create_only: true })
            .catch(() => undefined)
        }
      >
        Create
      </button>
    </>
  );
}

it('shows why a file could not be created', async () => {
  const error = vi.spyOn(showToast, 'error');
  const success = vi.spyOn(showToast, 'success');
  renderWithApi(<CreateFile />, {
    'POST /api/v1/servers/1/stacks/web/files/write': serverError(400, 'notes.txt already exists'),
  });
  fireEvent.click(screen.getByText('Open'));
  fireEvent.click(screen.getByText('Create'));
  await waitFor(() => expect(error).toHaveBeenCalledWith('notes.txt already exists'));
  expect(success).not.toHaveBeenCalled();
});
