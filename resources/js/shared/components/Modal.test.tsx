import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfirmationModal } from './ConfirmationModal';
import { Modal } from './Modal';

afterEach(cleanup);

const pressEscape = () => fireEvent.keyDown(document.activeElement!, { key: 'Escape' });

describe('Modal', () => {
  it('is announced as a dialog named by its title', () => {
    render(
      <Modal isOpen onClose={vi.fn()} title="Rename Service">
        body
      </Modal>
    );
    expect(screen.getByRole('dialog', { name: 'Rename Service' })).toBeTruthy();
  });

  it('closes on Escape, but not when it refuses clicks outside', () => {
    const onClose = vi.fn();
    const modal = (closeOnOverlayClick: boolean) => (
      <Modal isOpen onClose={onClose} title="Edit" closeOnOverlayClick={closeOnOverlayClick}>
        body
      </Modal>
    );
    const { rerender } = render(modal(false));
    pressEscape();
    expect(onClose).not.toHaveBeenCalled();

    rerender(modal(true));
    pressEscape();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes only the top dialog on Escape', () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    const stack = (innerOpen: boolean) => (
      <>
        <Modal isOpen onClose={closeOuter} title="Outer">
          outer
        </Modal>
        <Modal isOpen={innerOpen} onClose={closeInner} title="Inner">
          inner
        </Modal>
      </>
    );
    const { rerender } = render(stack(false));
    rerender(stack(true));
    pressEscape();
    expect(closeInner).toHaveBeenCalledOnce();
    expect(closeOuter).not.toHaveBeenCalled();

    rerender(stack(false));
    pressEscape();
    expect(closeOuter).toHaveBeenCalledOnce();
  });

  it('moves focus to the first field, keeps Tab inside and gives focus back', () => {
    const page = (isOpen: boolean) => (
      <>
        <button>Opener</button>
        <Modal
          isOpen={isOpen}
          onClose={vi.fn()}
          title="Create"
          footer={<button type="button">Save</button>}
        >
          <form>
            <input aria-label="Name" />
          </form>
        </Modal>
      </>
    );
    const { rerender } = render(page(false));
    screen.getByText('Opener').focus();

    rerender(page(true));
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));

    screen.getByText('Save').focus();
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByLabelText('Close modal'));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByText('Save'));

    rerender(page(false));
    expect(document.activeElement).toBe(screen.getByText('Opener'));
  });

  it('does not put focus on the button that deletes', () => {
    render(
      <ConfirmationModal
        isOpen
        onClose={vi.fn()}
        onConfirm={vi.fn()}
        title="Delete User"
        message="Sure?"
        confirmText="Delete"
        variant="danger"
      />
    );
    expect(document.activeElement).toBe(screen.getByRole('dialog', { name: 'Delete User' }));
  });
});
