import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FileEntry } from '../../../../api/generated/models';
import { FileTreeNode } from './FileTreeNode';

function dragImageFor(name: string): HTMLElement {
  const entry = { name, path: name, is_directory: false } as FileEntry;
  const setDragImage = vi.fn();
  render(
    <FileTreeNode
      entry={entry}
      depth={0}
      isExpanded={false}
      isSelected={false}
      isLoading={false}
      onSelect={() => {}}
      onContextMenu={() => {}}
      canWrite
      getChildren={() => []}
      checkExpanded={() => false}
      checkSelected={() => false}
      checkLoading={() => false}
      getError={() => undefined}
      onReload={() => {}}
    >
      {[]}
    </FileTreeNode>
  );

  fireEvent.dragStart(screen.getByText(name), {
    dataTransfer: { setData: vi.fn(), setDragImage, effectAllowed: '' },
  });

  expect(setDragImage).toHaveBeenCalledOnce();
  return setDragImage.mock.calls[0][0] as HTMLElement;
}

describe('FileTreeNode drag image', () => {
  it.each(['<img src=x onerror=alert(1)>', '<b>bold.txt', 'a&amp;b.txt'])(
    'shows the file name %s as plain text',
    (name) => {
      const dragImage = dragImageFor(name);

      expect(dragImage.textContent?.trim()).toBe(name);
      expect(dragImage.querySelector('img, b')).toBeNull();
    }
  );

  it('keeps the icon beside an ordinary file name', () => {
    const dragImage = dragImageFor('notes.txt');

    expect(dragImage.textContent?.trim()).toBe('notes.txt');
    expect(dragImage.querySelector('svg path')).not.toBeNull();
  });
});
