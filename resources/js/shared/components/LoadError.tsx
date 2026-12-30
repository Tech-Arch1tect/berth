import { messageFromApiError } from '../utils/api-errors';
import { Banner } from './Banner';
import { Button } from './Button';

interface LoadErrorProps {
  what: string;
  query: { error: unknown; refetch: () => unknown };
}

export function LoadError({ what, query }: LoadErrorProps) {
  if (!query.error) return null;
  return (
    <Banner tone="danger" className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="font-semibold">{`The ${what} could not be loaded`}</p>
        <p>{messageFromApiError(query.error, 'The server did not answer.')}</p>
      </div>
      <Button onClick={() => query.refetch()}>Try Again</Button>
    </Banner>
  );
}
