import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

import { PageControls } from './PageControls';

afterEach(cleanup);

describe('PageControls', () => {
  it('renders nothing for a single page', () => {
    const { container } = render(<PageControls page={1} totalPages={1} onPageChange={() => {}} />);
    expect(container.innerHTML).toBe('');
  });

  it('moves between pages and stops at the ends', () => {
    const onPageChange = vi.fn();
    const { rerender } = render(
      <PageControls page={1} totalPages={3} onPageChange={onPageChange} />
    );
    expect(screen.getByText('Page 1 of 3')).toBeTruthy();
    expect((screen.getByText('Previous') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Next'));
    expect(onPageChange).toHaveBeenLastCalledWith(2);

    rerender(<PageControls page={3} totalPages={3} onPageChange={onPageChange} />);
    expect((screen.getByText('Next') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByText('Previous'));
    expect(onPageChange).toHaveBeenLastCalledWith(2);
  });
});
