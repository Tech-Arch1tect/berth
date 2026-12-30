import { useState, type ReactNode } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { ChevronDownIcon, ChevronRightIcon, CubeIcon } from '@heroicons/react/24/outline';
import type {
  ContainerImageDetails,
  ImageHistoryLayer,
  ImageUpdate,
} from '../../../../api/generated/models';
import { Banner } from '../../../../shared/components/Banner';
import { CopyButton } from '../../../../shared/components/CopyButton';
import { Rows, Section, Tag } from '../../../../shared/components/Details';
import { theme } from '../../../../shared/theme';
import { cn } from '../../../../shared/utils/cn';
import { formatBytes } from '../../../../shared/utils/formatters';
import { UpdateAvailableBadge } from '../../../image-updates/components/UpdateAvailableBadge';

const shortId = (id: string) => id.replace(/^sha256:/, '').slice(0, 12);
const ago = (time: number | string) =>
  formatDistanceToNow(new Date(typeof time === 'number' ? time * 1000 : time), { addSuffix: true });

const copyable = (shown: string, text: string, label: string) => (
  <span className="inline-flex items-center gap-1">
    <span className="break-all">{shown}</span>
    <CopyButton text={text} label={label} />
  </span>
);

const tags = (values: string[]) => (
  <span className="flex flex-wrap justify-end gap-1">
    {values.map((value) => (
      <Tag key={value}>{value}</Tag>
    ))}
  </span>
);

const Lines = ({ title, lines }: { title: string; lines: string[] }) =>
  lines.length > 0 && (
    <Section title={`${title} (${lines.length})`}>
      <ul
        className={cn(
          'max-h-40 space-y-1 overflow-y-auto break-all font-mono text-xs',
          theme.text.standard
        )}
      >
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </Section>
  );

const Fact = ({ label, children }: { label: string; children: ReactNode }) => (
  <div>
    <dt className={cn('text-xs', theme.text.muted)}>{label}</dt>
    <dd className={cn('text-sm font-medium', theme.text.strong)}>{children}</dd>
  </div>
);

function BuildStep({ layer }: { layer: ImageHistoryLayer }) {
  const command = layer.created_by
    .replace(/^\/bin\/sh -c #\(nop\)/, '')
    .replace(/^\/bin\/(ba)?sh -c /, 'RUN ')
    .trim();
  if (!command) return null;
  const [, instruction, rest] = /^([A-Z]+)\s+([\s\S]*)$/.exec(command) ?? [];
  return (
    <li className="space-y-1 border-l-2 border-zinc-200 px-3 py-2 dark:border-zinc-700">
      <div className={cn('flex items-center gap-2 text-xs', theme.text.subtle)}>
        {instruction && <Tag>{instruction}</Tag>}
        {layer.size > 0 && formatBytes(layer.size)}
        <span className="ml-auto shrink-0">{ago(layer.created)}</span>
      </div>
      <code className={cn('block break-all text-xs', theme.text.standard)}>{rest ?? command}</code>
      {layer.comment && <p className={cn('text-xs italic', theme.text.subtle)}>{layer.comment}</p>}
    </li>
  );
}

interface ContainerImageCardProps {
  imageDetails: ContainerImageDetails;
  update?: ImageUpdate;
}

export function ContainerImageCard({ imageDetails, update }: ContainerImageCardProps) {
  const [expanded, setExpanded] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const {
    container_name: name,
    image_name: image,
    image_id: id,
    image_info: info,
    image_history: history,
  } = imageDetails;
  const { config } = info;
  const newer = update?.update_available && !update.check_error;
  const Chevron = expanded ? ChevronDownIcon : ChevronRightIcon;
  const HistoryChevron = showHistory ? ChevronDownIcon : ChevronRightIcon;

  return (
    <div className="rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
      <div className="space-y-4 p-4">
        <div className="flex items-start gap-3">
          <div className={cn('rounded-lg p-2', theme.intent.info.surface, theme.text.info)}>
            <CubeIcon className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className={cn('font-semibold', theme.text.strong)}>{name}</h3>
              <UpdateAvailableBadge count={newer ? 1 : 0} variant="compact" />
            </div>
            <div className={cn('font-mono text-sm', theme.text.muted)}>
              {copyable(image, image, 'Copy image name')}
            </div>
          </div>
          <button
            type="button"
            aria-expanded={expanded}
            aria-label={`${expanded ? 'Hide' : 'Show'} details of ${name}`}
            onClick={() => setExpanded(!expanded)}
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center',
              theme.buttons.ghost,
              theme.text.muted
            )}
          >
            <Chevron className="h-5 w-5" />
          </button>
        </div>

        <dl className="grid grid-cols-2 gap-4 md:grid-cols-4">
          <Fact label="Architecture">{info.architecture}</Fact>
          <Fact label="OS">{info.os}</Fact>
          <Fact label="Size">{formatBytes(info.size)}</Fact>
          <Fact label="Created">{ago(info.created)}</Fact>
        </dl>

        {newer && (
          <Banner tone="info">
            <p className="font-medium">A newer image is available in the registry</p>
            <p className="break-all font-mono text-xs">
              {`Running: ${update.current_repo_digest}`}
            </p>
            <p className="break-all font-mono text-xs">{`Latest: ${update.latest_repo_digest}`}</p>
          </Banner>
        )}
        {update?.check_error && (
          <Banner tone="warning">{`Image update check failed: ${update.check_error}`}</Banner>
        )}
      </div>

      {expanded && (
        <div className="space-y-6 border-t border-zinc-200 p-4 dark:border-zinc-800">
          <div className="grid gap-6 md:grid-cols-2">
            <Section title="Image">
              <Rows
                values={{
                  'Image ID': copyable(shortId(id), id, 'Copy full image ID'),
                  'Parent image':
                    info.parent &&
                    copyable(shortId(info.parent), info.parent, 'Copy parent image ID'),
                  Author: info.author,
                  'Docker version': info.docker_version,
                  Layers: info.rootfs.layers && String(info.rootfs.layers.length),
                  Tags: info.repo_tags?.length ? tags(info.repo_tags) : undefined,
                }}
              />
            </Section>
            <Section title="Configuration">
              <Rows
                values={{
                  User: config.user,
                  'Working directory': config.working_dir,
                  'Exposed ports': config.exposed_ports && tags(Object.keys(config.exposed_ports)),
                  Entrypoint: config.entrypoint?.join(' '),
                  Command: config.cmd?.join(' '),
                }}
              />
            </Section>
          </div>
          {!!info.repo_digests?.length && (
            <Section title="Repository digests">
              {info.repo_digests.map((digest) => (
                <div key={digest} className={cn('font-mono text-xs', theme.text.standard)}>
                  {copyable(digest, digest, 'Copy digest')}
                </div>
              ))}
            </Section>
          )}
          <Lines
            title="Labels"
            lines={Object.entries(config.labels ?? {}).map(([key, value]) => `${key}=${value}`)}
          />
          <Lines title="Environment variables" lines={config.env ?? []} />
          {history?.length > 0 && (
            <div>
              <button
                type="button"
                aria-expanded={showHistory}
                onClick={() => setShowHistory(!showHistory)}
                className={cn(
                  'flex min-h-11 items-center gap-2 text-sm font-medium',
                  theme.text.standard
                )}
              >
                <HistoryChevron className="h-4 w-4" />
                {`Dockerfile History (${history.length} ${history.length === 1 ? 'layer' : 'layers'})`}
              </button>
              {showHistory && (
                <ol className="max-h-96 space-y-1 overflow-y-auto">
                  {history.map((layer, index) => (
                    <BuildStep key={index} layer={layer} />
                  ))}
                </ol>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
