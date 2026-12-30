import type { ComponentProps, ComponentType } from 'react';
import {
  CircleStackIcon,
  CubeIcon,
  DocumentDuplicateIcon,
  FolderIcon,
  GlobeAltIcon,
} from '@heroicons/react/24/outline';
import type {
  BuildCacheInfo,
  ContainerInfo,
  ImageInfo,
  MaintenanceInfo,
  NetworkInfo,
  VolumeInfo,
} from '../../api/generated/models';
import type { Tag } from '../../shared/components/Details';
import { formatBytes, formatDate, formatRelativeTime } from '../../shared/utils/formatters';
import { timeValue, type SortValue } from '../../shared/utils/tableRows';
import type { Kind, State } from './maintenanceSearch';

type Tone = ComponentProps<typeof Tag>['tone'];
type Cell = [header: string, text: string, sort: SortValue];

export interface Entry {
  id: string;
  name: string;
  states: State[];
  status: { label: string; tone: Tone; note?: string };
  cells: Cell[];
  facts: Record<string, string>;
  labels?: Record<string, string>;
  deletionBlocked?: string;
}

interface Related {
  title: string;
  kind: Kind;
  items: { id: string; name: string }[];
}

interface KindInfo {
  label: string;
  noun: string;
  icon: ComponentType<{ className?: string }>;
  defaultSort: string;
  hasStack?: boolean;
  deletable?: boolean;
  count: (info: MaintenanceInfo) => number;
  size?: (info: MaintenanceInfo) => number;
  unusedSize?: (info: MaintenanceInfo) => number;
  entries: (info: MaintenanceInfo) => Entry[];
}

const PROJECT = 'com.docker.compose.project';
export const stackOf = ({ labels }: Entry) => labels?.[PROJECT];
export const isComposeLabel = (label: string) => label.startsWith('com.docker.compose.');

const IN_USE = { label: 'In use', tone: 'success' } as const;
const UNUSED = { label: 'Unused', tone: 'neutral' } as const;

const shortId = (id: string) => id.substring(0, 12);
const size = (bytes: number): Cell =>
  bytes < 0 ? ['Size', 'unknown', null] : ['Size', formatBytes(bytes), bytes];
const created = (time: string): Cell => ['Created', formatDate(time), timeValue(time)];
const containerCount = (count: number) => `${count} container${count === 1 ? '' : 's'}`;

export const imageName = ({ id, tags }: ImageInfo) =>
  tags.length > 0 ? tags.join(', ') : `<untagged> ${shortId(id)}`;

const imageEntry = (image: ImageInfo): Entry => {
  const own = image.shared_size >= 0 ? image.size - image.shared_size : null;
  return {
    id: image.id,
    name: imageName(image),
    states: [image.unused ? 'unused' : 'used'],
    status: image.dangling
      ? { label: 'Dangling', tone: 'warning' }
      : image.unused
        ? UNUSED
        : IN_USE,
    cells: [
      size(image.size),
      ['Not shared', own === null ? 'unknown' : formatBytes(own), own],
      [
        'Used by',
        image.containers === 0 ? 'nothing' : containerCount(image.containers),
        image.containers,
      ],
      created(image.created),
    ],
    facts: { ID: image.id },
    deletionBlocked:
      image.containers > 0
        ? `${containerCount(image.containers)} still use this image. Remove them first.`
        : undefined,
  };
};

const CONTAINER_TONES: Record<string, Tone> = {
  running: 'success',
  paused: 'warning',
  restarting: 'warning',
  removing: 'warning',
  created: 'info',
};

const containerEntry = (container: ContainerInfo): Entry => {
  const { state, status } = container;
  const image = container.image.replace(/^sha256:([0-9a-f]{12})[0-9a-f]+$/, '<untagged> $1');
  const unhealthy = status.includes('(unhealthy)');
  const label = state.charAt(0).toUpperCase() + state.slice(1);
  const failed = state === 'exited' && !status.startsWith('Exited (0)');
  const states: State[] = [state === 'running' ? 'running' : 'stopped'];
  if (state === 'restarting') states.push('restarting');
  if (unhealthy) states.push('unhealthy');
  return {
    id: container.id,
    name: container.name || shortId(container.id),
    states,
    status: {
      label: unhealthy ? 'Unhealthy' : label,
      tone: unhealthy || failed ? 'danger' : (CONTAINER_TONES[state] ?? 'neutral'),
      note: status
        .replace(label, '')
        .replace(' (unhealthy)', '')
        .replace(/^ \((\d+)\)/, 'code $1,')
        .trim(),
    },
    cells: [['Image', image, image], size(container.size)],
    facts: {
      Service: container.labels?.['com.docker.compose.service'] ?? '',
      Created: formatDate(container.created),
      ID: container.id,
    },
    labels: container.labels,
    deletionBlocked:
      container.removal === 'never'
        ? `This container is ${state}. Stop it before removing it.`
        : undefined,
  };
};

const volumeEntry = (volume: VolumeInfo): Entry => ({
  id: volume.name,
  name: volume.name,
  states: [volume.unused ? 'unused' : 'used'],
  status: volume.unused ? UNUSED : IN_USE,
  cells: [size(volume.size), ['Driver', volume.driver, volume.driver], created(volume.created)],
  facts: { Type: volume.anonymous ? 'anonymous' : 'named', 'Stored at': volume.mountpoint },
  labels: volume.labels,
  deletionBlocked: volume.unused
    ? undefined
    : 'A container still mounts this volume. Remove it first.',
});

const BUILT_IN_NETWORKS = ['bridge', 'host', 'none'];

const networkEntry = (network: NetworkInfo): Entry => {
  const builtIn = BUILT_IN_NETWORKS.includes(network.name);
  return {
    id: network.id,
    name: network.name,
    states: builtIn ? [] : [network.unused ? 'unused' : 'used'],
    status: builtIn ? { label: 'Built in', tone: 'info' } : network.unused ? UNUSED : IN_USE,
    cells: [
      ['Driver', network.driver, network.driver],
      ['Subnet', network.subnet || 'n/a', network.subnet || null],
      created(network.created),
    ],
    facts: { Scope: network.scope, Internal: network.internal ? 'yes' : 'no', ID: network.id },
    labels: network.labels,
    deletionBlocked: builtIn
      ? 'This network is built into Docker.'
      : network.unused
        ? undefined
        : 'A container is still attached to this network. Remove it first.',
  };
};

const cacheEntry = (record: BuildCacheInfo): Entry => ({
  id: record.id,
  name: record.description || record.id,
  states: [],
  status: record.in_use ? IN_USE : UNUSED,
  cells: [
    size(record.size),
    ['Type', record.type, record.type],
    [
      'Last used',
      record.last_used ? formatRelativeTime(record.last_used) : 'never',
      timeValue(record.last_used),
    ],
  ],
  facts: {
    'Times used': String(record.usage_count),
    'Shared with an image': record.shared ? 'yes' : 'no',
    Created: formatDate(record.created),
    ID: record.id,
  },
});

export const relatedTo = (info: MaintenanceInfo, kind: Kind, { id, name }: Entry): Related[] => {
  const { containers } = info.container_summary;
  if (kind !== 'containers') {
    const users = containers.filter(
      (container) =>
        (kind === 'images' && container.image_id === id) ||
        (kind === 'volumes' && container.volumes?.includes(name)) ||
        (kind === 'networks' && container.networks?.includes(name))
    );
    return [{ title: 'Used by', kind: 'containers', items: users }];
  }
  const container = containers.find((candidate) => candidate.id === id);
  if (!container) return [];
  return [
    {
      title: 'Image',
      kind: 'images',
      items: info.image_summary.images
        .filter((image) => image.id === container.image_id)
        .map((image) => ({ id: image.id, name: imageName(image) })),
    },
    {
      title: 'Volumes',
      kind: 'volumes',
      items: (container.volumes ?? []).map((volume) => ({ id: volume, name: volume })),
    },
    {
      title: 'Networks',
      kind: 'networks',
      items: info.network_summary.networks.filter((network) =>
        container.networks?.includes(network.name)
      ),
    },
  ];
};

export const KIND_INFO: Record<Kind, KindInfo> = {
  images: {
    label: 'Images',
    noun: 'image',
    icon: DocumentDuplicateIcon,
    defaultSort: 'Size',
    deletable: true,
    count: (info) => info.image_summary.total.count,
    size: (info) => info.image_summary.total.size,
    entries: (info) => info.image_summary.images.map(imageEntry),
  },
  containers: {
    label: 'Containers',
    noun: 'container',
    icon: CircleStackIcon,
    defaultSort: 'Name',
    hasStack: true,
    deletable: true,
    count: (info) => info.container_summary.total.count,
    size: (info) => info.container_summary.total.size,
    entries: (info) => info.container_summary.containers.map(containerEntry),
  },
  volumes: {
    label: 'Volumes',
    noun: 'volume',
    icon: FolderIcon,
    defaultSort: 'Size',
    hasStack: true,
    deletable: true,
    count: (info) => info.volume_summary.total.count,
    size: (info) => info.volume_summary.total.size,
    unusedSize: (info) => info.volume_summary.unused.size,
    entries: (info) => info.volume_summary.volumes.map(volumeEntry),
  },
  networks: {
    label: 'Networks',
    noun: 'network',
    icon: GlobeAltIcon,
    defaultSort: 'Name',
    hasStack: true,
    deletable: true,
    count: (info) => info.network_summary.total_count,
    entries: (info) => info.network_summary.networks.map(networkEntry),
  },
  'build-cache': {
    label: 'Build Cache',
    noun: 'build cache record',
    icon: CubeIcon,
    defaultSort: 'Size',
    count: (info) => info.build_cache_summary.total.count,
    size: (info) => info.build_cache_summary.total.size,
    entries: (info) => info.build_cache_summary.cache.map(cacheEntry),
  },
};
