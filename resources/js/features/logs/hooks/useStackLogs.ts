import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  getApiV1ServersServeridStacksStacknameContainersContainerNameLogs,
  getApiV1ServersServeridStacksStacknameLogs,
} from '../../../api/generated/logs/logs';
import type { LogEntry } from '../../../api/generated/models';

const LIVE_INTERVAL = 5000;
const MAX_LINES = 2000;

interface StackLogsOptions {
  serverid: number;
  stackname: string;
  containers?: string[];
  tail: number;
  since: string;
  live: boolean;
}

const byTime = (a: LogEntry, b: LogEntry) => Date.parse(a.timestamp) - Date.parse(b.timestamp);

const lineKey = ({ timestamp, source, message }: LogEntry) => `${timestamp} ${source} ${message}`;

const append = (known: LogEntry[], fresh: LogEntry[]) => {
  const last = known.slice(-1)[0].timestamp;
  const seen = new Set(known.filter(({ timestamp }) => timestamp === last).map(lineKey));
  return [...known, ...fresh.filter((entry) => !seen.has(lineKey(entry)))].slice(-MAX_LINES);
};

export function useStackLogs(options: StackLogsOptions) {
  const { serverid, stackname, containers, tail, since, live } = options;
  const queryClient = useQueryClient();
  const queryKey = ['stack-logs', serverid, stackname, containers, tail, since];

  return useQuery({
    queryKey,
    queryFn: async () => {
      const known = queryClient.getQueryData<LogEntry[]>(queryKey) ?? [];
      const params = known.length
        ? { tail: MAX_LINES, since: known.slice(-1)[0].timestamp, timestamps: true }
        : { tail, since: since || undefined, timestamps: true };
      const replies = await Promise.all(
        containers
          ? containers.map((container) =>
              getApiV1ServersServeridStacksStacknameContainersContainerNameLogs(
                serverid,
                stackname,
                container,
                params
              )
            )
          : [getApiV1ServersServeridStacksStacknameLogs(serverid, stackname, params)]
      );
      const fresh = replies.flatMap(({ data }) => data?.logs ?? []).sort(byTime);
      return known.length ? append(known, fresh) : fresh;
    },
    gcTime: 0,
    refetchInterval: live && LIVE_INTERVAL,
  });
}
