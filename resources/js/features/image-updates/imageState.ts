import type { ComposeService, Container, ImageUpdate } from '../../api/generated/models';
import { formatRelativeTime } from '../../shared/utils/formatters';

export interface ImageChecks {
  updates: ImageUpdate[];
  upToDate: ImageUpdate[];
  enabled: boolean;
  skippedRegistries: string[];
}

export interface ImageState {
  kind: 'available' | 'failed' | 'current' | 'off' | 'unchecked';
  label: string;
  detail?: string;
  update?: ImageUpdate;
}

const registryOf = (image: string) => {
  const [first, ...rest] = image.split('/');
  return rest.length > 0 && /[.:]/.test(first) ? first : 'docker.io';
};

const checkedAt = ({ last_checked_at: time }: ImageUpdate) =>
  time ? `checked ${formatRelativeTime(time)}` : undefined;

const unchecked = (detail: string): ImageState => ({
  kind: 'unchecked',
  label: 'Not checked',
  detail,
});

export function imageStateOf(
  { updates, upToDate, enabled, skippedRegistries }: ImageChecks,
  service: string,
  { name, image, state }: Pick<Container, 'name' | 'image' | 'state'>
): ImageState {
  const isThis = ({ container_name: checked }: ImageUpdate) =>
    checked === name || checked === service;
  const update = updates.find(isThis);
  const current = upToDate.find(isThis);
  if (update?.check_error) {
    return { kind: 'failed', label: 'Check failed', detail: update.check_error };
  }
  if (update) {
    return { kind: 'available', label: 'Update available', detail: checkedAt(update), update };
  }
  if (!enabled) return { kind: 'off', label: 'Not checked', detail: 'Update checks are off' };
  if (current) return { kind: 'current', label: 'Up to date', detail: checkedAt(current) };
  if (image.includes('@')) return unchecked('Pinned to a fixed version');
  const registry = registryOf(image);
  if (skippedRegistries.includes(registry)) {
    return unchecked(`Images from ${registry} are not checked`);
  }
  if (state !== 'running') return unchecked('Only running containers are checked');
  return unchecked('No check has included it yet');
}

export const knownState = (known: ImageState | undefined, next: ImageState | undefined) =>
  known && known.kind !== 'unchecked' ? known : next;

export function imageStatesOf(checks: ImageChecks, services: ComposeService[]) {
  const states = new Map<string, ImageState>();
  for (const { name, containers } of services) {
    for (const container of containers ?? []) {
      if (container.state === 'not created') continue;
      const state = imageStateOf(checks, name, container);
      states.set(container.image, knownState(states.get(container.image), state) ?? state);
    }
  }
  return [...states.values()];
}
