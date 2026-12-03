import { describe, expect, it } from 'vitest';
import { isValidBackupLabel } from './utils';

describe('isValidBackupLabel', () => {
  it('accepts ordinary labels and an empty label', () => {
    expect(isValidBackupLabel("nightly (before upgrade): v2's")).toBe(true);
    expect(isValidBackupLabel('')).toBe(true);
  });

  it('refuses a comma, which the backup tool would split into separate tags', () => {
    expect(isValidBackupLabel('hello, run:evil')).toBe(false);
  });
});
