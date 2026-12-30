import { useEffect, useRef, useState } from 'react';
import { deepEqual, useNavigate, useRouter, useSearch } from '@tanstack/react-router';

export function useAddressState<State extends object>() {
  const known = useSearch({ strict: false });
  const search = known as State;
  const router = useRouter();
  const navigate = useNavigate();
  const [state, setState] = useState(search);
  const written = useRef(search);

  useEffect(() => {
    const latest = router.latestLocation.search as State;
    if (deepEqual(latest, written.current, { ignoreUndefined: true })) return;
    written.current = latest;
    setState(search);
  }, [search, router]);

  const change = (next: Partial<State>) => {
    const updated = { ...state, ...next };
    written.current = updated;
    setState(updated);
    void navigate({ to: '.', search: updated as never, replace: true, resetScroll: false });
  };

  return [state, change] as const;
}
