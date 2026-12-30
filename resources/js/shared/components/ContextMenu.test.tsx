import { useState } from 'react';
import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { TrashIcon } from '@heroicons/react/24/outline';
import { menuPosition, type MenuPosition } from '../utils/menuPosition';
import { ContextMenu, type MenuItem } from './ContextMenu';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const chosen = vi.fn();
const item = (label: string, change: Partial<MenuItem> = {}): MenuItem => ({
  label,
  icon: TrashIcon,
  onSelect: () => chosen(label),
  ...change,
});

function Page() {
  const [position, setPosition] = useState<MenuPosition | null>(null);
  return (
    <>
      <button onClick={(event) => setPosition(menuPosition(event))}>Open</button>
      <input aria-label="Search" />
      {position && (
        <ContextMenu
          label="Actions"
          position={position}
          groups={[[item('One'), item('Two', { disabled: true })], [], [item('Three')]]}
          onClose={() => setPosition(null)}
        />
      )}
    </>
  );
}

const open = (at: { clientX?: number; clientY?: number } = { clientX: 10, clientY: 20 }) => {
  chosen.mockClear();
  render(<Page />);
  const button = screen.getByRole('button', { name: 'Open' });
  button.focus();
  fireEvent.click(button, at);
  return button;
};
const focused = () => document.activeElement?.textContent;
const key = (name: string) =>
  fireEvent.keyDown(document.activeElement as HTMLElement, { key: name });

it('moves through the usable items with the keyboard and returns focus', () => {
  const button = open();
  expect(focused()).toBe('One');
  key('ArrowDown');
  expect(focused()).toBe('Three');
  key('ArrowDown');
  expect(focused()).toBe('One');
  key('ArrowUp');
  expect(focused()).toBe('Three');
  key('Home');
  expect(focused()).toBe('One');
  key('End');
  expect(focused()).toBe('Three');
  key('Escape');
  expect(screen.queryByRole('menu')).toBeNull();
  expect(document.activeElement).toBe(button);
});

it('runs an item once and closes', () => {
  open();
  fireEvent.click(screen.getByRole('menuitem', { name: 'Three' }));
  expect(chosen.mock.calls).toEqual([['Three']]);
  expect(screen.queryByRole('menu')).toBeNull();
});

it('closes on a press outside without taking the focus away from there', () => {
  open();
  fireEvent.pointerDown(screen.getByRole('menuitem', { name: 'One' }));
  expect(screen.getByRole('menu')).toBeTruthy();
  const search = screen.getByLabelText('Search');
  search.focus();
  fireEvent.pointerDown(search);
  expect(screen.queryByRole('menu')).toBeNull();
  expect(document.activeElement).toBe(search);
});

it('stays inside the window, using its real size', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(420);
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(220);
  open({ clientX: window.innerWidth - 5, clientY: window.innerHeight - 310 });
  const { left, top } = screen.getByRole('menu').style;
  expect(parseInt(left) + 220).toBeLessThanOrEqual(window.innerWidth);
  expect(parseInt(top) + 420).toBeLessThanOrEqual(window.innerHeight);
});

it('opens beside the button when it is pressed with the keyboard', () => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 300,
    bottom: 200,
  } as DOMRect);
  open({ clientX: 0, clientY: 0 });
  expect(screen.getByRole('menu').style.left).toBe('300px');
  expect(screen.getByRole('menu').style.top).toBe('200px');
});
