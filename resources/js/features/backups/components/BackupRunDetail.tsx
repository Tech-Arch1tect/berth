import type { ReactNode } from 'react';
import type { Run } from '../../../api/generated/models';
import { Banner } from '../../../shared/components/Banner';
import { Button } from '../../../shared/components/Button';
import { Section } from '../../../shared/components/Details';
import { theme } from '../../../shared/theme';
import { cn } from '../../../shared/utils/cn';
import { formatBytes, formatDate, formatDuration } from '../../../shared/utils/formatters';
import { describeComponent, describeStopMode } from '../utils';
import { BackupStatusBadge } from './BackupStatusBadge';

interface BackupRunDetailProps {
  run: Run;
  locked?: boolean;
  onRestore?: (run: Run) => void;
  onDelete?: (run: Run) => void;
  onBrowse?: (run: Run, componentId: string, label: string) => void;
}

const Item = ({ children }: { children: ReactNode }) => (
  <li
    className={cn(
      'space-y-1 rounded-lg border border-zinc-200 p-3 text-xs dark:border-zinc-700',
      theme.text.muted
    )}
  >
    {children}
  </li>
);

export function BackupRunDetail({
  run,
  locked,
  onRestore,
  onDelete,
  onBrowse,
}: BackupRunDetailProps) {
  return (
    <>
      <div className={cn('space-y-1 text-sm', theme.text.muted)}>
        <div className="flex flex-wrap items-center gap-2">
          <BackupStatusBadge status={run.status} />
          <span className="font-mono text-xs">{run.id.slice(0, 8)}</span>
        </div>
        <div className="flex gap-2 py-1 empty:hidden">
          {onRestore && run.status === 'completed' && (
            <Button disabled={locked} onClick={() => onRestore(run)}>
              Restore…
            </Button>
          )}
          {onDelete && (
            <Button tone="danger" disabled={locked} onClick={() => onDelete(run)}>
              Delete…
            </Button>
          )}
        </div>
        {run.label && <p className={cn('font-medium', theme.text.strong)}>{run.label}</p>}
        <p>
          {`Started ${formatDate(run.started_at)}`}
          {run.finished_at && `, finished ${formatDate(run.finished_at)}`}
        </p>
        <p>{describeStopMode(run.stop_mode)}</p>
        {run.verified && (
          <p className={theme.text.success}>Repository integrity verified after this backup</p>
        )}
        {run.restic_version && <p className="text-xs">{run.restic_version}</p>}
      </div>

      {run.verified === false && (
        <Banner tone="danger">
          Repository integrity check failed after this backup
          {run.verify_error && `: ${run.verify_error}`}
        </Banner>
      )}
      {run.error && <Banner tone="danger">{run.error}</Banner>}

      <Section title={`Components (${run.components.length})`}>
        <ul className="space-y-2">
          {run.components.map((component) => {
            const { label, detail } = describeComponent(component);
            const { snapshot_id: snapshot } = component;
            return (
              <Item key={component.id}>
                <div className="flex items-center justify-between gap-2">
                  <span className={cn('text-sm font-medium', theme.text.strong)}>{label}</span>
                  <span className="flex items-center gap-2">
                    {snapshot && onBrowse && component.kind !== 'secrets' && (
                      <button
                        type="button"
                        onClick={() => onBrowse(run, component.id, label)}
                        className={cn(
                          'min-h-11 font-medium hover:underline pointer-fine:min-h-0',
                          theme.text.info
                        )}
                      >
                        Browse files
                      </button>
                    )}
                    <span className="font-mono">{snapshot?.slice(0, 8)}</span>
                  </span>
                </div>
                {detail && <p className="break-all font-mono">{detail}</p>}
                {component.error ? (
                  <p className={theme.text.danger}>{component.error}</p>
                ) : (
                  <p>
                    {`${formatBytes(component.bytes_added)} added · ${component.files_new} new / ${component.files_changed} changed / ${component.files_unmodified} unchanged files · ${formatDuration(Math.round(component.duration_secs * 10) / 10)}`}
                  </p>
                )}
              </Item>
            );
          })}
        </ul>
      </Section>

      {!!run.skipped?.length && (
        <Section title={`Not backed up (${run.skipped.length})`}>
          <ul className="space-y-2">
            {run.skipped.map(({ kind, target, service, reason }, index) => (
              <Item key={index}>
                <p className={cn('text-sm', theme.text.standard)}>
                  {kind}
                  {target && ` at ${target}`}
                  {service && ` (${service})`}
                </p>
                <p>{reason}</p>
              </Item>
            ))}
          </ul>
        </Section>
      )}
    </>
  );
}
