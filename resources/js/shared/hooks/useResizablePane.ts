import { useState } from 'react';

interface ResizablePaneOptions {
  storageKey: string;
  initial: number;
  min: number;
  share: number;
  side: 'offsetWidth' | 'offsetHeight';
}

export function useResizablePane({ storageKey, initial, min, share, side }: ResizablePaneOptions) {
  const [container, setContainer] = useState<HTMLElement | null>(null);
  const [size, setSize] = useState(() => Number(localStorage.getItem(storageKey)) || initial);
  const max = Math.max(min, Math.floor((container?.[side] ?? 0) * share));

  const onResize = (wanted: number) => {
    const next = Math.round(Math.min(Math.max(wanted, min), max));
    localStorage.setItem(storageKey, String(next));
    setSize(next);
  };

  return { setContainer, pane: { size, min, max, onResize } };
}
