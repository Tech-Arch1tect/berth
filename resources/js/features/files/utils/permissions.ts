import type { FileAttributes } from '../types';

export const modeProblem = (mode: string | undefined) =>
  mode && !/^[0-7]{3}$/.test(mode) ? 'Enter three digits from 0 to 7' : undefined;

export const octalFromListing = (mode: string) =>
  (mode.slice(-9).match(/.{3}/g) ?? [])
    .map((group) =>
      [...group].reduce((sum, flag, index) => sum + (flag === '-' ? 0 : 4 >> index), 0)
    )
    .join('');

export const filledIn = (attributes: FileAttributes): FileAttributes =>
  Object.fromEntries(Object.entries(attributes).filter(([, value]) => value));

const id = (value: string | undefined) => (value ? Number(value) : undefined);

export const attributesForRequest = ({ mode, owner_id, group_id }: FileAttributes) => ({
  mode: mode || undefined,
  owner_id: id(owner_id),
  group_id: id(group_id),
});
