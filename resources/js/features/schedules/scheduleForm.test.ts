import { describe, expect, it } from 'vitest';
import {
  emptyScheduleForm,
  missingSchedulePermissions,
  moveServer,
  requestFromForm,
  validateScheduleForm,
  type ScheduleForm,
} from './scheduleForm';

const valid: ScheduleForm = {
  ...emptyScheduleForm('Europe/London'),
  name: 'patch core',
  stackName: 'core',
  serverIds: [3, 1],
};

describe('validateScheduleForm', () => {
  it('accepts a complete form', () => {
    expect(validateScheduleForm(valid)).toEqual({});
  });

  it.each([
    ['name', { name: '   ' }],
    ['name', { name: 'x'.repeat(101) }],
    ['stackName', { stackName: '../etc' }],
    ['stackName', { stackName: '-core' }],
    ['servers', { serverIds: [] }],
    ['windowEnd', { windowEnd: '24:00' }],
    ['settleSeconds', { settleSeconds: '-1' }],
    ['settleSeconds', { settleSeconds: '601' }],
    ['settleSeconds', { settleSeconds: '1.5' }],
    ['timeoutSeconds', { timeoutSeconds: '9' }],
    ['timeoutSeconds', { timeoutSeconds: '' }],
  ])('refuses an invalid %s', (field, change) => {
    expect(validateScheduleForm({ ...valid, ...change })).toHaveProperty(field);
  });
});

describe('requestFromForm', () => {
  it('keeps the rollout order and converts the numbers', () => {
    expect(
      requestFromForm({ ...valid, name: ' patch core ', windowEnd: '05:00', settleSeconds: '0' })
    ).toEqual({
      name: 'patch core',
      stack_name: 'core',
      server_ids: [3, 1],
      cron_expression: '0 3 * * 0',
      timezone: 'Europe/London',
      window_end: '05:00',
      settle_seconds: 0,
      timeout_seconds: 180,
    });
  });
});

describe('missingSchedulePermissions', () => {
  it('names every permission a run needs that is not held', () => {
    expect(missingSchedulePermissions(['stacks.read', 'files.read'])).toEqual([
      'stacks.manage',
      'schedules.manage',
    ]);
    expect(
      missingSchedulePermissions(['schedules.manage', 'stacks.manage', 'stacks.read'])
    ).toEqual([]);
  });
});

describe('moveServer', () => {
  it('swaps a server with its neighbour and leaves the ends alone', () => {
    expect(moveServer([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    expect(moveServer([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveServer([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveServer([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});
