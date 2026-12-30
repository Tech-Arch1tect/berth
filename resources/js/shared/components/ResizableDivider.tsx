import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import { cn } from '../utils/cn';

const STEP = 16;

interface ResizableDividerProps {
  label: string;
  edge: 'right' | 'top';
  size: number;
  min: number;
  max: number;
  onResize: (size: number) => void;
}

const EDGES = {
  right: {
    orientation: 'vertical',
    shrink: 'ArrowLeft',
    grow: 'ArrowRight',
    line: 'w-1 cursor-col-resize',
    grip: 'inset-y-0 -left-1 -right-1 pointer-coarse:-right-6',
  },
  top: {
    orientation: 'horizontal',
    shrink: 'ArrowDown',
    grow: 'ArrowUp',
    line: 'h-1 cursor-row-resize',
    grip: 'inset-x-0 -bottom-1 -top-1 pointer-coarse:-top-6',
  },
} as const;

export function ResizableDivider({ label, edge, size, min, max, onResize }: ResizableDividerProps) {
  const { orientation, shrink, grow, line, grip } = EDGES[edge];
  const grabbedAt = useRef<number | null>(null);
  const position = (event: PointerEvent) => (edge === 'right' ? event.clientX : -event.clientY);
  const release = () => {
    grabbedAt.current = null;
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const next = { [shrink]: size - STEP, [grow]: size + STEP, Home: min, End: max }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    onResize(next);
  };

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      aria-valuenow={size}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        grabbedAt.current = position(event) - size;
      }}
      onPointerMove={(event) => {
        if (grabbedAt.current !== null) onResize(position(event) - grabbedAt.current);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      className={cn(
        'relative shrink-0 touch-none select-none bg-zinc-200 outline-none transition-colors hover:bg-teal-400 focus-visible:bg-teal-500 active:bg-teal-500 dark:bg-zinc-700 dark:hover:bg-teal-600 dark:active:bg-teal-500',
        line
      )}
    >
      <div className={cn('absolute', grip)} />
    </div>
  );
}
