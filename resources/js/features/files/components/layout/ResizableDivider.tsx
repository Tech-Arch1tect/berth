import { useRef, type KeyboardEvent } from 'react';

const STEP = 16;

interface ResizableDividerProps {
  width: number;
  min: number;
  max: number;
  onResize: (width: number) => void;
}

export function ResizableDivider({ width, min, max, onResize }: ResizableDividerProps) {
  const grabbedAt = useRef<number | null>(null);
  const release = () => {
    grabbedAt.current = null;
  };

  const handleKeyDown = (event: KeyboardEvent) => {
    const next = { ArrowLeft: width - STEP, ArrowRight: width + STEP, Home: min, End: max }[
      event.key
    ];
    if (next === undefined) return;
    event.preventDefault();
    onResize(next);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the file tree"
      aria-valuenow={width}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture(event.pointerId);
        grabbedAt.current = event.clientX - width;
      }}
      onPointerMove={(event) => {
        if (grabbedAt.current !== null) onResize(event.clientX - grabbedAt.current);
      }}
      onPointerUp={release}
      onPointerCancel={release}
      className="relative w-1 shrink-0 cursor-col-resize touch-none select-none bg-zinc-200 outline-none transition-colors hover:bg-teal-400 focus-visible:bg-teal-500 active:bg-teal-500 dark:bg-zinc-700 dark:hover:bg-teal-600 dark:active:bg-teal-500"
    >
      <div className="absolute inset-y-0 -left-1 -right-1 pointer-coarse:-right-6" />
    </div>
  );
}
