import { useEffect, useState } from 'react';
import { theme } from '../theme';
import { formatRelativeTime } from '../utils/formatters';

export function UpdatedAgo({ at }: { at: number }) {
  const [, tick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => tick((count) => count + 1), 30_000);
    return () => clearInterval(interval);
  }, []);
  if (!at) return null;
  return (
    <span className={theme.text.subtle}>
      {`Updated ${formatRelativeTime(new Date(at).toISOString())}`}
    </span>
  );
}
