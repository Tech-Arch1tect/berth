import type { ComponentType } from 'react';
import {
  ChevronRightIcon,
  CircleStackIcon,
  FolderIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';
import type { Network, Volume } from '../../../../api/generated/models';
import { LoadError } from '../../../../shared/components/LoadError';
import { cn } from '../../../../shared/utils/cn';
import { theme } from '../../../../shared/theme';
import type { Loadable } from '../../hooks/stackQueries';
import { isMount, volumeLabel, volumeUsers } from '../../utils/volumes';
import type { SidebarSelection } from '../sidebar/types';
import { Section } from '../../../../shared/components/Details';

interface RowProps {
  icon: ComponentType<{ className?: string }>;
  label: string;
  note: string;
  onClick: () => void;
}

const Row = ({ icon: Icon, label, note, onClick }: RowProps) => (
  <button
    type="button"
    onClick={onClick}
    className="flex min-h-[52px] w-full items-center gap-3 rounded-xl border border-zinc-200 bg-white px-4 py-3 text-left transition-colors hover:border-teal-400 dark:border-zinc-800 dark:bg-zinc-900 dark:hover:border-teal-600"
  >
    <Icon className={cn('h-5 w-5 shrink-0', theme.text.subtle)} />
    <span className="min-w-0 flex-1">
      <span className={cn('block truncate font-medium', theme.text.strong)}>{label}</span>
      <span className={cn('block break-words text-xs', theme.text.subtle)}>{note}</span>
    </span>
    <ChevronRightIcon className={cn('h-5 w-5 shrink-0', theme.text.subtle)} />
  </button>
);

const networkNote = ({ exists, ipam, containers }: Network) => {
  if (!exists) return 'not created';
  const amount = Object.keys(containers ?? {}).length;
  return [
    ...(ipam?.config ?? []).flatMap(({ subnet }) => (subnet ? [subnet] : [])),
    `${amount} ${amount === 1 ? 'container' : 'containers'}`,
  ].join(', ');
};

const None = ({ children }: { children: string }) => (
  <p className={cn('text-sm italic', theme.text.subtle)}>{children}</p>
);

interface ResourcesListPanelProps {
  networks: Loadable<Network[]>;
  volumes: Loadable<Volume[]>;
  onSelect: (selection: SidebarSelection) => void;
}

export function ResourcesListPanel({ networks, volumes, onSelect }: ResourcesListPanelProps) {
  const realVolumes = volumes.data?.filter((volume) => !isMount(volume));
  const mounts = volumes.data?.filter(isMount) ?? [];
  const volumeRow = (volume: Volume, icon: RowProps['icon'], missing: string) => (
    <Row
      key={volume.name}
      icon={icon}
      label={volumeLabel(volume.name)}
      note={volume.exists ? volumeUsers(volume) || 'not used' : missing}
      onClick={() => onSelect({ type: 'volume', volumeName: volume.name })}
    />
  );

  return (
    <div className="space-y-6 p-4">
      <Section title="Networks">
        <div className="space-y-2">
          <LoadError what="networks" query={networks} />
          {networks.data?.length === 0 && <None>No networks defined.</None>}
          {networks.data?.map((network) => (
            <Row
              key={network.name}
              icon={GlobeAltIcon}
              label={network.name}
              note={networkNote(network)}
              onClick={() => onSelect({ type: 'network', networkName: network.name })}
            />
          ))}
        </div>
      </Section>
      <Section title="Volumes">
        <div className="space-y-2">
          <LoadError what="volumes" query={volumes} />
          {realVolumes?.length === 0 && <None>No volumes defined.</None>}
          {realVolumes?.map((volume) => volumeRow(volume, CircleStackIcon, 'not created'))}
        </div>
      </Section>
      {mounts.length > 0 && (
        <Section title="Mounted folders">
          <div className="space-y-2">
            {mounts.map((volume) => volumeRow(volume, FolderIcon, 'not in use'))}
          </div>
        </Section>
      )}
    </div>
  );
}
