import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { showToast } from '../utils/toast';
import { CopyButton } from './CopyButton';

vi.mock('../utils/toast', () => ({ showToast: { error: vi.fn() } }));

afterEach(cleanup);

it('never claims a copy that the browser refused', async () => {
  Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
  render(<CopyButton text="secret" label="Copy token" />);

  fireEvent.click(screen.getByRole('button', { name: 'Copy token' }));

  await waitFor(() => expect(showToast.error).toHaveBeenCalledOnce());
  expect(screen.queryByRole('button', { name: 'Copied' })).toBeNull();
});
