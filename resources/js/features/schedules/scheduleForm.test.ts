import { describe, expect, it } from 'vitest';
import {
  commandLine,
  copySteps,
  emptyScheduleForm,
  formFromJob,
  missingSchedulePermissions,
  moveItem,
  newStep,
  newTarget,
  permissionsForSteps,
  requestFromForm,
  stepTitle,
  validateScheduleForm,
  wrapInShell,
  type ScheduleForm,
  type StepForm,
  type TargetForm,
} from './scheduleForm';
import type { JobInfo } from '../../api/generated/models';

function target(changes: Partial<TargetForm> = {}): TargetForm {
  return { ...newTarget(3, 'core'), ...changes };
}

function form(...targets: TargetForm[]): ScheduleForm {
  return { ...emptyScheduleForm('Europe/London'), name: 'patch core', targets };
}

function command(changes: Partial<StepForm> = {}): StepForm {
  return {
    ...newStep('command'),
    service: 'app',
    arguments: ['php', 'artisan', 'down'],
    ...changes,
  };
}

function compose(changes: Partial<StepForm['operation']>): StepForm {
  const step = newStep('compose');
  return { ...step, operation: { ...step.operation, ...changes } };
}

describe('validateScheduleForm', () => {
  it('accepts a complete form', () => {
    expect(
      validateScheduleForm(form(target(), target({ serverId: 1, stackName: 'proxy' })))
    ).toEqual({});
  });

  it.each([
    ['name', { name: '   ' }],
    ['name', { name: 'x'.repeat(101) }],
    ['windowEnd', { windowEnd: '24:00' }],
    ['targets', { targets: [] }],
  ])('refuses an invalid %s', (field, change) => {
    expect(validateScheduleForm({ ...form(target()), ...change })).toHaveProperty(field);
  });

  it.each([
    ['without a server', { serverId: 0 }],
    ['with an unsafe stack name', { stackName: '../etc' }],
    ['with a stack name that looks like an option', { stackName: '-core' }],
    ['without steps', { steps: [] }],
  ])('refuses a target %s and names the target', (_, change) => {
    const invalid = target(change);
    expect(validateScheduleForm(form(target(), invalid))).toHaveProperty(`target-${invalid.key}`);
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
    [
      'a compose step with an option value out of range',
      compose({ command: 'stop', flags: ['--timeout'], values: { '--timeout': '0' } }),
    ],
  ])('refuses %s and names the step', (_, step) => {
    expect(validateScheduleForm(form(target({ steps: [newStep('pull'), step] })))).toHaveProperty(
      `step-${step.key}`
    );
  });
});

describe('requestFromForm', () => {
  it('sends each target with only the settings each step type takes, in order', () => {
    const restart = compose({
      command: 'restart',
      flags: ['--timeout', '--no-deps'],
      values: { '--timeout': '5' },
      services: ['web', 'worker'],
    });
    const wait = { ...newStep('wait_healthy'), services: ['web'] };
    const dump = command({
      service: ' db ',
      arguments: ['sh', '-c', 'pg_dump app > /backups/app.sql'],
      timeoutSeconds: '600',
    });
    expect(
      requestFromForm({
        ...form(
          target({
            serverId: 3,
            stackName: ' core ',
            steps: [dump, { ...newStep('backup'), service: 'ignored' }],
          }),
          target({
            serverId: 1,
            stackName: 'proxy',
            continueOnFailure: true,
            steps: [restart, wait],
          })
        ),
        name: ' patch core ',
        windowEnd: '05:00',
        notifyOn: 'every_run',
        destinationIds: [7, 2],
      })
    ).toEqual({
      name: 'patch core',
      cron_expression: '0 3 * * 0',
      timezone: 'Europe/London',
      window_end: '05:00',
      notify_on: 'every_run',
      destination_ids: [7, 2],
      targets: [
        {
          server_id: 3,
          stack_name: 'core',
          continue_on_failure: false,
          steps: [
            {
              type: 'command',
              services: ['db'],
              arguments: ['sh', '-c', 'pg_dump app > /backups/app.sql'],
              timeout_seconds: 600,
              run_after_failure: false,
            },
            { type: 'backup', run_after_failure: false },
          ],
        },
        {
          server_id: 1,
          stack_name: 'proxy',
          continue_on_failure: true,
          steps: [
            {
              type: 'compose',
              operation: 'restart',
              arguments: ['--timeout', '5', '--no-deps'],
              services: ['web', 'worker'],
              run_after_failure: false,
            },
            {
              type: 'wait_healthy',
              services: ['web'],
              timeout_seconds: 180,
              settle_seconds: 10,
              run_after_failure: false,
            },
          ],
        },
      ],
    });
  });

  it('gives a new target the pull, recreate and health wait steps', () => {
    expect(requestFromForm(form(target())).targets[0].steps).toEqual([
      { type: 'pull', run_after_failure: false },
      { type: 'up', run_after_failure: false },
      { type: 'wait_healthy', timeout_seconds: 180, settle_seconds: 10, run_after_failure: false },
    ]);
  });
});

describe('formFromJob', () => {
  const job = {
    name: 'patch core',
    targets: [
      {
        server_id: 1,
        server_name: 'alpha',
        server_deleted: false,
        stack_name: 'proxy',
        continue_on_failure: true,
        steps: [
          {
            type: 'compose',
            operation: 'up',
            services: ['web'],
            arguments: ['--pull=always', '--force-recreate', '--wait-timeout', '90'],
            timeout_seconds: 0,
            settle_seconds: 0,
            run_after_failure: false,
          },
          {
            type: 'wait_healthy',
            operation: '',
            services: ['web'],
            arguments: [],
            timeout_seconds: 60,
            settle_seconds: 5,
            run_after_failure: true,
          },
        ],
      },
      {
        server_id: 2,
        server_name: 'gone',
        server_deleted: true,
        stack_name: 'core',
        continue_on_failure: false,
        steps: [],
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
  } as unknown as JobInfo;

  it('drops targets on deleted servers and keeps the rest unchanged when saved again', () => {
    const loaded = formFromJob(job);
    expect(loaded.notifyOn).toBe('every_run');
    expect(loaded.destinationIds).toEqual([5, 9]);
    expect(loaded.targets.map((t) => t.serverId)).toEqual([1]);
    expect(requestFromForm(loaded).targets).toEqual([
      {
        server_id: 1,
        stack_name: 'proxy',
        continue_on_failure: true,
        steps: [
          {
            type: 'compose',
            operation: 'up',
            services: ['web'],
            arguments: ['--pull', 'always', '--force-recreate', '--wait-timeout', '90'],
            run_after_failure: false,
          },
          {
            type: 'wait_healthy',
            services: ['web'],
            timeout_seconds: 60,
            settle_seconds: 5,
            run_after_failure: true,
          },
        ],
      },
    ]);
  });
});

describe('copySteps', () => {
  it('copies steps so editing a copy leaves the original alone', () => {
    const original = [compose({ command: 'restart', services: ['web'] }), command()];
    const copied = copySteps(original);
    copied[0].operation.services.push('db');
    copied[1].arguments[0] = 'rm';

    expect(original[0].operation.services).toEqual(['web']);
    expect(original[1].arguments[0]).toBe('php');
    expect(copied.map((step) => step.key)).not.toContain(original[0].key);
  });
});

describe('permissionsForSteps', () => {
  it('asks for the permission each step needs', () => {
    expect(permissionsForSteps([newStep('backup'), newStep('wait_healthy')])).toEqual([
      'schedules.manage',
      'stacks.read',
      'backups.manage',
    ]);
    expect(permissionsForSteps([newStep('wait_healthy')])).toEqual([
      'schedules.manage',
      'stacks.read',
    ]);
    expect(permissionsForSteps([compose({ command: 'down' })])).toEqual([
      'schedules.manage',
      'stacks.read',
      'stacks.manage',
    ]);
  });

  it('names what is missing', () => {
    expect(
      missingSchedulePermissions(['stacks.read', 'files.read'], permissionsForSteps(target().steps))
    ).toEqual(['schedules.manage', 'stacks.manage']);
  });
});

describe('stepTitle', () => {
  it('shows a compose step as the command it runs', () => {
    expect(
      stepTitle({
        type: 'compose',
        operation: 'restart',
        services: ['web'],
        arguments: ['-t', '5'],
      })
    ).toBe('docker compose restart -t 5 web');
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
