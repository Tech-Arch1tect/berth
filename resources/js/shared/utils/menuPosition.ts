import type { MouseEvent } from 'react';

export interface MenuPosition {
  x: number;
  y: number;
}

export function menuPosition(event: MouseEvent): MenuPosition {
  if (event.clientX || event.clientY) return { x: event.clientX, y: event.clientY };
  const { left, bottom } = event.currentTarget.getBoundingClientRect();
  return { x: left, y: bottom };
}
