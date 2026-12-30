import type { Volume } from '../../../api/generated/models';

const MOUNT_PREFIX = /^(bind|tmpfs):/;

export const isMount = ({ name }: Volume) => MOUNT_PREFIX.test(name);

const UNNAMED = /^[0-9a-f]{64}$/;

export const volumeLabel = (name: string) =>
  UNNAMED.test(name) ? 'Unnamed volume' : name.replace(MOUNT_PREFIX, '');

export const volumeUsers = ({ used_by: users }: Volume) =>
  (users ?? [])
    .flatMap(({ service_name, mounts }) =>
      (mounts ?? []).map(({ target }) => `${target} in ${service_name}`)
    )
    .join(', ');
