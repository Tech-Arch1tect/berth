import { describe, expect, it } from 'vitest';
import {
  commandLine,
  emptyScheduleForm,
  formFromJob,
  missingSchedulePermissions,
  moveItem,
  newStep,
  permissionsForServer,
  requestFromForm,
  validateScheduleForm,
  withoutRemovedServers,
  wrapInShell,
  type ScheduleForm,
  type StepForm,
} from './scheduleForm';
import type { JobInfo } from '../../api/generated/models';

const valid: ScheduleForm = {
  ...emptyScheduleForm('Europe/London'),
  name: 'patch core',
  stackName: 'core',
  serverIds: [3, 1],
};

function command(changes: Partial<StepForm> = {}): StepForm {
  return {
    ...newStep('command'),
    service: 'app',
    arguments: ['php', 'artisan', 'down'],
    ...changes,
  };
}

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
    ['steps', { steps: [] }],
  ])('refuses an invalid %s', (field, change) => {
    expect(validateScheduleForm({ ...valid, ...change })).toHaveProperty(field);
  });

  it.each([
    ['a command without a service', command({ service: '' })],
    ['a command whose service looks like an option', command({ service: '-T' })],
    ['a command without a program', command({ arguments: [''] })],
    ['a command with a timeout of zero', command({ timeoutSeconds: '0' })],
    ['a health wait with a short timeout', { ...newStep('wait_healthy'), timeoutSeconds: '9' }],
    [
      'a health wait with a fractional settle time',
      { ...newStep('wait_healthy'), settleSeconds: '1.5' },
    ],
    ['a step limited to no servers', { ...newStep('pull'), onlySomeServers: true, serverIds: [] }],
  ])('refuses %s and names the step', (_, step) => {
    expect(validateScheduleForm({ ...valid, steps: [newStep('pull'), step] })).toHaveProperty(
      `step-${step.key}`
    );
  });
});

describe('requestFromForm', () => {
  it('sends only the settings each step type takes, in order', () => {
    const dump = command({
      service: ' db ',
      arguments: ['sh', '-c', 'pg_dump app > /backups/app.sql'],
      timeoutSeconds: '600',
      onlySomeServers: true,
      serverIds: [1],
    });
    const cleanUp = command({ arguments: ['php', 'artisan', 'up'], runAfterFailure: true });
    expect(
      requestFromForm({
        ...valid,
        name: ' patch core ',
        windowEnd: '05:00',
        notifyOn: 'every_run',
        destinationIds: [7, 2],
        steps: [
          dump,
          { ...newStep('backup'), service: 'ignored' },
          newStep('wait_healthy'),
          cleanUp,
        ],
      })
    ).toEqual({
      name: 'patch core',
      stack_name: 'core',
      server_ids: [3, 1],
      cron_expression: '0 3 * * 0',
      timezone: 'Europe/London',
      window_end: '05:00',
      notify_on: 'every_run',
      destination_ids: [7, 2],
      steps: [
        {
          type: 'command',
          service: 'db',
          arguments: ['sh', '-c', 'pg_dump app > /backups/app.sql'],
          timeout_seconds: 600,
          run_after_failure: false,
          server_ids: [1],
        },
        { type: 'backup', run_after_failure: false },
        {
          type: 'wait_healthy',
          timeout_seconds: 180,
          settle_seconds: 10,
          run_after_failure: false,
        },
        {
          type: 'command',
          service: 'app',
          arguments: ['php', 'artisan', 'up'],
          timeout_seconds: 300,
          run_after_failure: true,
        },
      ],
    });
  });

  it('defaults to pulling, recreating and waiting for health', () => {
    expect(requestFromForm(valid).steps).toEqual([
      { type: 'pull', run_after_failure: false },
      { type: 'up', run_after_failure: false },
      { type: 'wait_healthy', timeout_seconds: 180, settle_seconds: 10, run_after_failure: false },
    ]);
  });
});

describe('formFromJob', () => {
  it('drops deleted servers from the job and from its steps', () => {
    const form = formFromJob({
      name: 'patch core',
      stack_name: 'core',
      servers: [
        { server_id: 1, server_name: 'alpha', deleted: false },
        { server_id: 2, server_name: 'gone', deleted: true },
      ],
      steps: [
        {
          type: 'command',
          service: 'db',
          arguments: ['true'],
          timeout_seconds: 30,
          settle_seconds: 0,
          run_after_failure: false,
          server_ids: [1, 2],
        },
      ],
      cron_expression: '0 3 * * 0',
      timezone: 'UTC',
      window_end: '',
      notify_on: 'every_run',
      destinations: [
        { id: 5, name: 'ops mail', kind: 'email' },
        { id: 9, name: 'ops hook', kind: 'webhook' },
      ],
    } as JobInfo);
    expect(form.notifyOn).toBe('every_run');
    expect(form.destinationIds).toEqual([5, 9]);
    expect(form.serverIds).toEqual([1]);
    expect(form.steps[0]).toMatchObject({
      onlySomeServers: true,
      serverIds: [1],
      timeoutSeconds: '30',
    });
  });
});

describe('permissionsForServer', () => {
  it('asks for the permission of each step that runs on the server', () => {
    const backupOnFirst = { ...newStep('backup'), onlySomeServers: true, serverIds: [1] };
    expect(permissionsForServer([backupOnFirst, newStep('wait_healthy')], 1)).toEqual([
      'schedules.manage',
      'stacks.read',
      'backups.manage',
    ]);
    expect(permissionsForServer([backupOnFirst, newStep('wait_healthy')], 2)).toEqual([
      'schedules.manage',
      'stacks.read',
    ]);
    expect(permissionsForServer([command(), newStep('pull')], 2)).toEqual([
      'schedules.manage',
      'stacks.read',
      'stacks.manage',
    ]);
  });

  it('names what is missing', () => {
    expect(
      missingSchedulePermissions(
        ['stacks.read', 'files.read'],
        permissionsForServer(valid.steps, 1)
      )
    ).toEqual(['schedules.manage', 'stacks.manage']);
  });
});

describe('withoutRemovedServers', () => {
  it('removes a server from step lists and leaves an emptied list for validation to catch', () => {
    const limited = { ...newStep('pull'), onlySomeServers: true, serverIds: [2] };
    const [step] = withoutRemovedServers([limited], [1]);
    expect(step).toMatchObject({ onlySomeServers: true, serverIds: [] });
    expect(validateScheduleForm({ ...valid, serverIds: [1], steps: [step] })).toHaveProperty(
      `step-${step.key}`
    );
  });
});

describe('commands', () => {
  it('previews arguments with the quoting a shell would need to pass them unchanged', () => {
    expect(commandLine(['pg_dump', 'app > /x.sql', "it's", '--flag=1'])).toBe(
      `pg_dump 'app > /x.sql' 'it'\\''s' --flag=1`
    );
  });

  it('wraps the arguments as typed in sh -c so shell syntax works', () => {
    expect(wrapInShell(['pg_dump', 'app', '>', '/x.sql', ''])).toEqual([
      'sh',
      '-c',
      'pg_dump app > /x.sql',
    ]);
  });
});

describe('moveItem', () => {
  it('swaps an item with its neighbour and leaves the ends alone', () => {
    expect(moveItem([1, 2, 3], 2, -1)).toEqual([1, 3, 2]);
    expect(moveItem([1, 2, 3], 0, 1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});
