import type { Volume } from '../../../api/generated/models';

const MOUNT_PREFIX = /^(bind|tmpfs):/;

export const isMount = ({ name }: Volume) => MOUNT_PREFIX.test(name);

export const volumeLabel = ({ name }: Volume) => name.replace(MOUNT_PREFIX, '');
